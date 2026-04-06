import { NextRequest } from "next/server";
import { runAgentQuery } from "@/lib/agent";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { prompt, mcpEnabled } = (await req.json()) as {
    prompt: string;
    mcpEnabled?: boolean;
  };

  if (!prompt || typeof prompt !== "string" || prompt.trim() === "") {
    return new Response(JSON.stringify({ error: "prompt is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const message of runAgentQuery(prompt.trim(), mcpEnabled ?? false)) {
          const chunks = buildChunks(message);
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(chunk));
          }
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "error", error: errMsg })}\n\n`)
        );
      } finally {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

/** Map SDK messages to one or more SSE chunks sent to the client. */
function buildChunks(msg: SDKMessage): string[] {
  const chunks: string[] = [];

  // Final result message
  if (msg.type === "result") {
    if (msg.subtype === "success") {
      // Emit the final answer
      chunks.push(`data: ${JSON.stringify({ type: "result", text: msg.result })}\n\n`);
      // Emit a stop debug event with turn/cost/duration info
      chunks.push(
        `data: ${JSON.stringify({
          type: "debug_stop",
          num_turns: msg.num_turns,
          cost_usd: msg.total_cost_usd,
          duration_ms: msg.duration_ms,
        })}\n\n`
      );
    } else {
      // Error result — emit error + debug_stop
      const errorText = msg.errors?.join("; ") ?? msg.subtype;
      chunks.push(`data: ${JSON.stringify({ type: "error", error: errorText })}\n\n`);
      chunks.push(
        `data: ${JSON.stringify({
          type: "debug_stop",
          num_turns: msg.num_turns,
          cost_usd: msg.total_cost_usd,
          duration_ms: msg.duration_ms,
          error: errorText,
        })}\n\n`
      );
    }
    return chunks;
  }

  // Full assistant turn — extract text + any tool_use blocks
  if (msg.type === "assistant") {
    const content = msg.message?.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== "object" || !("type" in block)) continue;

        if ((block as { type: string }).type === "text") {
          const text = (block as { type: "text"; text: string }).text;
          if (text) {
            chunks.push(`data: ${JSON.stringify({ type: "assistant", text })}\n\n`);
          }
        } else if ((block as { type: string }).type === "tool_use") {
          const tool = block as { type: "tool_use"; id: string; name: string; input: unknown };
          chunks.push(
            `data: ${JSON.stringify({
              type: "debug_tool_use",
              tool_id: tool.id,
              tool_name: tool.name,
              tool_input: tool.input,
            })}\n\n`
          );
        }
      }
    }
    return chunks;
  }

  // User turn (synthetic) — look for tool_result blocks
  if (msg.type === "user") {
    const content = msg.message?.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (
          !block ||
          typeof block !== "object" ||
          !("type" in block) ||
          (block as { type: string }).type !== "tool_result"
        )
          continue;

        const result = block as {
          type: "tool_result";
          tool_use_id: string;
          content?: unknown;
        };

        // Extract text from the tool result content
        let resultText = "";
        if (typeof result.content === "string") {
          resultText = result.content;
        } else if (Array.isArray(result.content)) {
          resultText = result.content
            .filter(
              (c): c is { type: "text"; text: string } =>
                c !== null &&
                typeof c === "object" &&
                "type" in c &&
                (c as { type: string }).type === "text"
            )
            .map((c) => c.text)
            .join("");
        }

        chunks.push(
          `data: ${JSON.stringify({
            type: "debug_tool_result",
            tool_id: result.tool_use_id,
            result_text: resultText,
          })}\n\n`
        );
      }
    }
  }

  // Tool use summary (fired after a batch of tool calls)
  if (msg.type === "tool_use_summary") {
    chunks.push(
      `data: ${JSON.stringify({ type: "debug_tool_summary", summary: msg.summary })}\n\n`
    );
  }

  return chunks;
}
