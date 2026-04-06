"use client";

import { useState, useRef, useEffect, FormEvent } from "react";

// ---------------------------------------------------------------------------
// CSV helpers
// ---------------------------------------------------------------------------

type MessageSegment =
  | { kind: "text"; content: string }
  | { kind: "csv"; content: string };

/** Split a message string into alternating prose and ```csv ... ``` segments. */
function parseCsvBlocks(text: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  const regex = /```csv\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: "text", content: text.slice(lastIndex, match.index) });
    }
    segments.push({ kind: "csv", content: match[1] });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ kind: "text", content: text.slice(lastIndex) });
  }

  return segments;
}

/** Derive a safe filename from the first (header) row of CSV content. */
function csvFilename(csvContent: string): string {
  const header = csvContent.split("\n")[0] ?? "download";
  const name = header
    .split(",")
    .map((h) => h.trim())
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  return (name || "download") + ".csv";
}

/** Trigger a client-side file download. */
function downloadCsv(csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = csvFilename(csvContent);
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Debug event types
// ---------------------------------------------------------------------------

type DebugEvent =
  | { kind: "prompt_sent"; ts: string; text: string }
  | { kind: "tool_use"; ts: string; tool_id: string; tool_name: string; tool_input: unknown }
  | { kind: "tool_result"; ts: string; tool_id: string; result_text: string }
  | { kind: "tool_summary"; ts: string; summary: string }
  | { kind: "assistant_chunk"; ts: string; chars: number }
  | { kind: "stop"; ts: string; num_turns: number; cost_usd: number; duration_ms: number; error?: string }
  | { kind: "rating"; ts: string; score: number; reason: string }
  | { kind: "rating_error"; ts: string; message: string }
  | { kind: "error"; ts: string; message: string };

function nowTs(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// ---------------------------------------------------------------------------
// DebugPanel component
// ---------------------------------------------------------------------------

function DebugPanel({ events }: { events: DebugEvent[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events]);

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2 border-b border-gray-200 bg-gray-50 shrink-0">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
          Agent Steps
        </span>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        {events.length === 0 && (
          <p className="text-xs text-gray-400 text-center mt-6 px-2">
            Steps will appear here when a query is running.
          </p>
        )}
        {events.map((ev, i) => (
          <DebugEventRow key={i} event={ev} />
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

function DebugEventRow({ event }: { event: DebugEvent }) {
  const [expanded, setExpanded] = useState(false);

  const baseClass = "flex items-start gap-1.5 px-2 py-1 rounded text-xs font-mono leading-snug";

  switch (event.kind) {
    case "prompt_sent":
      return (
        <div className={`${baseClass} bg-blue-50 text-blue-800`}>
          <span className="shrink-0 text-blue-400">{event.ts}</span>
          <span className="shrink-0">→</span>
          <span className="truncate">
            Prompt: <span className="italic">{truncate(event.text, 60)}</span>
          </span>
        </div>
      );

    case "tool_use": {
      const inputStr = safeJson(event.tool_input);
      return (
        <div className={`${baseClass} flex-col bg-indigo-50 text-indigo-800`}>
          <div
            className="flex items-start gap-1.5 cursor-pointer w-full"
            onClick={() => setExpanded((x) => !x)}
          >
            <span className="shrink-0 text-indigo-400">{event.ts}</span>
            <span className="shrink-0">⚙</span>
            <span className="truncate font-semibold">{event.tool_name}</span>
            <span className="ml-auto shrink-0 text-indigo-400">{expanded ? "▲" : "▼"}</span>
          </div>
          {expanded && (
            <pre className="mt-1 ml-5 whitespace-pre-wrap break-all text-indigo-700 bg-indigo-100 rounded px-2 py-1 text-[10px]">
              {inputStr}
            </pre>
          )}
        </div>
      );
    }

    case "tool_result":
      return (
        <div className={`${baseClass} flex-col bg-green-50 text-green-800`}>
          <div
            className="flex items-start gap-1.5 cursor-pointer w-full"
            onClick={() => setExpanded((x) => !x)}
          >
            <span className="shrink-0 text-green-400">{event.ts}</span>
            <span className="shrink-0">←</span>
            <span className="truncate">Result: {truncate(event.result_text, 50)}</span>
            <span className="ml-auto shrink-0 text-green-400">{expanded ? "▲" : "▼"}</span>
          </div>
          {expanded && (
            <pre className="mt-1 ml-5 whitespace-pre-wrap break-all text-green-700 bg-green-100 rounded px-2 py-1 text-[10px]">
              {event.result_text || "(empty)"}
            </pre>
          )}
        </div>
      );

    case "tool_summary":
      return (
        <div className={`${baseClass} bg-purple-50 text-purple-800`}>
          <span className="shrink-0 text-purple-400">{event.ts}</span>
          <span className="shrink-0">∑</span>
          <span className="truncate italic">{event.summary}</span>
        </div>
      );

    case "assistant_chunk":
      return (
        <div className={`${baseClass} bg-gray-50 text-gray-500`}>
          <span className="shrink-0 text-gray-400">{event.ts}</span>
          <span className="shrink-0">💬</span>
          <span>Streaming… +{event.chars} chars</span>
        </div>
      );

    case "stop":
      return (
        <div className={`${baseClass} bg-emerald-50 text-emerald-800 font-semibold`}>
          <span className="shrink-0 text-emerald-400">{event.ts}</span>
          <span className="shrink-0">✓</span>
          <span>
            Done — {event.num_turns} turn{event.num_turns !== 1 ? "s" : ""}
            {event.cost_usd > 0 ? ` · $${event.cost_usd.toFixed(4)}` : ""}
            {event.duration_ms > 0 ? ` · ${(event.duration_ms / 1000).toFixed(1)}s` : ""}
          </span>
        </div>
      );

    case "rating":
      return (
        <div className={`${baseClass} flex-col bg-orange-50 text-orange-800`}>
          <div className="flex items-start gap-1.5 w-full">
            <span className="shrink-0 text-orange-400">{event.ts}</span>
            <span className="shrink-0">★</span>
            <span className="font-semibold">{event.score}/10</span>
          </div>
          <p className="ml-5 mt-0.5 text-[10px] text-orange-700 whitespace-pre-wrap break-words">
            {event.reason}
          </p>
        </div>
      );

    case "rating_error":
      return (
        <div className={`${baseClass} bg-orange-50 text-orange-600`}>
          <span className="shrink-0 text-orange-400">{event.ts}</span>
          <span className="shrink-0">★</span>
          <span className="truncate">Rating failed: {event.message}</span>
        </div>
      );

    case "error":
      return (
        <div className={`${baseClass} bg-red-50 text-red-800`}>
          <span className="shrink-0 text-red-400">{event.ts}</span>
          <span className="shrink-0">✕</span>
          <span className="truncate">{event.message}</span>
        </div>
      );
  }
}

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

// ---------------------------------------------------------------------------
// Chat types
// ---------------------------------------------------------------------------

type Rating =
  | { status: "done"; score: number; reason: string }
  | { status: "error" };

interface Message {
  role: "user" | "assistant";
  content: string;
  rating?: Rating;
}

// ---------------------------------------------------------------------------
// AgentChat
// ---------------------------------------------------------------------------

export default function AgentChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugEvents, setDebugEvents] = useState<DebugEvent[]>([]);
  const [mcpEnabled, setMcpEnabled] = useState(false);
  // Track the current prompt so the rating call can reference it
  const currentPromptRef = useRef<string>("");
  // Track the index of the current assistant message placeholder
  const assistantMsgIndexRef = useRef<number>(-1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function appendDebug(ev: DebugEvent) {
    setDebugEvents((prev) => [...prev, ev]);
  }

  /** Fire a background rating request for the last assistant message. */
  async function requestRating(prompt: string, response: string, messageIndex: number) {
    try {
      const res = await fetch("/api/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, response }),
      });
      const data = (await res.json()) as unknown;
      if (
        res.ok &&
        data &&
        typeof data === "object" &&
        "score" in data &&
        "reason" in data &&
        typeof (data as Record<string, unknown>).score === "number" &&
        typeof (data as Record<string, unknown>).reason === "string"
      ) {
        const { score, reason } = data as { score: number; reason: string };
        appendDebug({ kind: "rating", ts: nowTs(), score, reason });
        setMessages((prev) => {
          const next = [...prev];
          next[messageIndex] = {
            ...next[messageIndex],
            rating: { status: "done", score, reason },
          };
          return next;
        });
      } else {
        const errMsg = (data && typeof data === "object" && "error" in data)
          ? String((data as Record<string, unknown>).error)
          : `HTTP ${res.status}`;
        appendDebug({ kind: "rating_error", ts: nowTs(), message: errMsg });
        setMessages((prev) => {
          const next = [...prev];
          next[messageIndex] = { ...next[messageIndex], rating: { status: "error" } };
          return next;
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendDebug({ kind: "rating_error", ts: nowTs(), message: msg });
      setMessages((prev) => {
        const next = [...prev];
        next[messageIndex] = { ...next[messageIndex], rating: { status: "error" } };
        return next;
      });
    }
  }

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [input]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || loading) return;

    setInput("");
    setLoading(true);
    currentPromptRef.current = prompt;

    // Clear debug log and record prompt-sent event
    setDebugEvents([{ kind: "prompt_sent", ts: nowTs(), text: prompt }]);

    // Append user message immediately
    setMessages((prev) => [...prev, { role: "user", content: prompt }]);

    // Add a placeholder for the assistant response and record its index
    setMessages((prev) => {
      assistantMsgIndexRef.current = prev.length;
      return [...prev, { role: "assistant", content: "" }];
    });

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, mcpEnabled }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Request failed: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice("data: ".length).trim();
          if (raw === "[DONE]") break;

          try {
            const event = JSON.parse(raw) as {
              type: string;
              text?: string;
              error?: string;
              tool_id?: string;
              tool_name?: string;
              tool_input?: unknown;
              result_text?: string;
              summary?: string;
              num_turns?: number;
              cost_usd?: number;
              duration_ms?: number;
            };

                if (event.type === "result" && event.text) {
                  const finalText = event.text;
                  const ratingIdx = assistantMsgIndexRef.current;
                  setMessages((prev) => {
                    const next = [...prev];
                    next[ratingIdx] = { role: "assistant", content: finalText };
                    return next;
                  });
                  // Fire background rating request after message is set
                  void requestRating(currentPromptRef.current, finalText, ratingIdx);
            } else if (event.type === "assistant" && event.text) {
              setMessages((prev) => {
                const next = [...prev];
                next[next.length - 1] = {
                  role: "assistant",
                  content: next[next.length - 1].content + event.text,
                };
                return next;
              });
              appendDebug({
                kind: "assistant_chunk",
                ts: nowTs(),
                chars: event.text.length,
              });
            } else if (event.type === "error") {
              const msg = event.error ?? "Unknown error";
              setMessages((prev) => {
                const next = [...prev];
                next[next.length - 1] = { role: "assistant", content: `Error: ${msg}` };
                return next;
              });
              appendDebug({ kind: "error", ts: nowTs(), message: msg });
            } else if (event.type === "debug_tool_use") {
              appendDebug({
                kind: "tool_use",
                ts: nowTs(),
                tool_id: event.tool_id ?? "",
                tool_name: event.tool_name ?? "(unknown)",
                tool_input: event.tool_input,
              });
            } else if (event.type === "debug_tool_result") {
              appendDebug({
                kind: "tool_result",
                ts: nowTs(),
                tool_id: event.tool_id ?? "",
                result_text: event.result_text ?? "",
              });
            } else if (event.type === "debug_tool_summary") {
              appendDebug({
                kind: "tool_summary",
                ts: nowTs(),
                summary: event.summary ?? "",
              });
            } else if (event.type === "debug_stop") {
              appendDebug({
                kind: "stop",
                ts: nowTs(),
                num_turns: event.num_turns ?? 0,
                cost_usd: event.cost_usd ?? 0,
                duration_ms: event.duration_ms ?? 0,
                error: event.error,
              });
            }
          } catch {
            // Malformed JSON line — skip
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong.";
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { role: "assistant", content: `Error: ${msg}` };
        return next;
      });
      appendDebug({ kind: "error", ts: nowTs(), message: msg });
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e as unknown as FormEvent);
    }
  }

  return (
    <div className="flex h-screen overflow-hidden">
      {/* ── Chat column ── */}
      <div className="flex flex-col flex-1 min-w-0">
        <div className="flex flex-col h-full max-w-3xl mx-auto w-full px-4">
          {/* Header */}
          <header className="py-6 border-b border-gray-200 flex items-center justify-between shrink-0">
            <div>
              <h1 className="text-2xl font-semibold text-gray-900">Duvo AI</h1>
              <p className="text-sm text-gray-500 mt-1">Ask anything</p>
            </div>
            <div className="flex items-center gap-3">
              {/* Weather MCP toggle */}
              <button
                type="button"
                onClick={() => setMcpEnabled((x) => !x)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  mcpEnabled
                    ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                    : "border-gray-300 bg-white text-gray-500 hover:bg-gray-50"
                }`}
                title={mcpEnabled ? "Disable Bible MCP" : "Enable Bible MCP"}
              >
                <span>📖</span>
                <span>Bible</span>
                {/* pill toggle */}
                <span
                  className={`relative inline-flex w-7 h-4 rounded-full transition-colors ${
                    mcpEnabled ? "bg-amber-500" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${
                      mcpEnabled ? "translate-x-3" : "translate-x-0"
                    }`}
                  />
                </span>
              </button>

              {/* Debug toggle */}
              <button
                onClick={() => setDebugOpen((x) => !x)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  debugOpen
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                <span>{debugOpen ? "✕" : "⚙"}</span>
                <span>Debug</span>
                {debugEvents.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      debugOpen ? "bg-indigo-200 text-indigo-800" : "bg-gray-200 text-gray-700"
                    }`}
                  >
                    {debugEvents.length}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Message list */}
          <div className="flex-1 overflow-y-auto py-6 space-y-6">
            {messages.length === 0 && (
              <p className="text-center text-gray-400 text-sm mt-16">
                Start a conversation by asking a question below.
              </p>
            )}

            {messages.map((msg, i) => (
              <div key={i}>
                <div
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-blue-600 text-white"
                        : "bg-gray-100 text-gray-900"
                    }`}
                  >
                    {msg.content === "" && msg.role === "assistant" ? (
                      <span className="inline-flex gap-1 items-center text-gray-400">
                        <span className="animate-bounce [animation-delay:-0.3s]">•</span>
                        <span className="animate-bounce [animation-delay:-0.15s]">•</span>
                        <span className="animate-bounce">•</span>
                      </span>
                    ) : (
                      parseCsvBlocks(msg.content).map((seg, si) =>
                        seg.kind === "text" ? (
                          <span key={si} className="whitespace-pre-wrap">
                            {seg.content}
                          </span>
                        ) : (
                          <div key={si} className="relative mt-2 mb-2">
                            <pre className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 text-xs font-mono overflow-x-auto whitespace-pre text-gray-800">
                              {seg.content}
                            </pre>
                            <button
                              onClick={() => downloadCsv(seg.content)}
                              className="absolute bottom-2 right-2 rounded-md bg-white border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors shadow-sm"
                            >
                              Download CSV
                            </button>
                          </div>
                        )
                      )
                    )}
                  </div>
                </div>
                {/* Rating badge — only for assistant messages */}
                {msg.role === "assistant" && msg.rating && (
                  <div className="flex justify-start mt-1 ml-1">
                    {msg.rating.status === "done" && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          msg.rating.score >= 8
                            ? "bg-emerald-100 text-emerald-700"
                            : msg.rating.score >= 5
                            ? "bg-yellow-100 text-yellow-700"
                            : "bg-red-100 text-red-700"
                        }`}
                        title={msg.rating.reason}
                      >
                        <span>{msg.rating.score}/10</span>
                        <span className="font-normal text-[10px] opacity-75 max-w-[260px] truncate">
                          {msg.rating.reason}
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}

            <div ref={bottomRef} />
          </div>

          {/* Input area */}
          <div className="py-4 border-t border-gray-200 shrink-0">
            <form onSubmit={handleSubmit} className="flex items-end gap-3">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a question… (Enter to send, Shift+Enter for newline)"
                rows={1}
                disabled={loading}
                className="flex-1 resize-none rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 max-h-48 overflow-y-auto"
              />
              <button
                type="submit"
                disabled={loading || input.trim() === ""}
                className="shrink-0 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* ── Debug sidebar ── */}
      {debugOpen && (
        <aside className="w-72 shrink-0 border-l border-gray-200 bg-white overflow-hidden flex flex-col">
          <DebugPanel events={debugEvents} />
        </aside>
      )}
    </div>
  );
}
