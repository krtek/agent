import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const RATING_SYSTEM_PROMPT =
  "You are a strict but fair answer quality evaluator. " +
  "Rate the following assistant response to the user's question on a scale of 0–10. " +
  "Respond with ONLY valid JSON in this exact format, no markdown, no extra text:\n" +
  '{"score": <integer 0-10>, "reason": "<one concise sentence>"}';

export async function POST(req: NextRequest) {
  const body = (await req.json()) as unknown;

  if (
    !body ||
    typeof body !== "object" ||
    !("prompt" in body) ||
    !("response" in body) ||
    typeof (body as Record<string, unknown>).prompt !== "string" ||
    typeof (body as Record<string, unknown>).response !== "string"
  ) {
    return new Response(JSON.stringify({ error: "prompt and response are required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { prompt, response } = body as { prompt: string; response: string };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "ANTHROPIC_API_KEY not set" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const userMessage =
    `User question:\n${prompt}\n\nAssistant response:\n${response}`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5",
        max_tokens: 256,
        system: RATING_SYSTEM_PROMPT,
        messages: [{ role: "user", content: userMessage }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return new Response(JSON.stringify({ error: `Anthropic API error: ${errText}` }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }

    const data = (await res.json()) as {
      content: { type: string; text: string }[];
    };

    const text = data.content.find((c) => c.type === "text")?.text ?? "";

    // Parse the JSON rating out of the response
    const parsed = JSON.parse(text) as unknown;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("score" in parsed) ||
      !("reason" in parsed) ||
      typeof (parsed as Record<string, unknown>).score !== "number" ||
      typeof (parsed as Record<string, unknown>).reason !== "string"
    ) {
      return new Response(JSON.stringify({ error: "Unexpected rating format" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { score, reason } = parsed as { score: number; reason: string };

    return new Response(JSON.stringify({ score, reason }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
