import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";

const BIBLE_MCP_URL = "https://bible.simplecohortllc.com/mcp";

/**
 * Run a Q&A query against Claude with WebFetch enabled.
 * When mcpEnabled is true, the weather MCP server is also attached.
 * Returns an async iterable of SDK messages.
 */
export function runAgentQuery(
  prompt: string,
  mcpEnabled = false
): AsyncIterable<SDKMessage> {
  const mcpOptions: Partial<Options> = mcpEnabled
    ? {
        mcpServers: {
          bible: { type: "http", url: BIBLE_MCP_URL },
        },
      }
    : {};

  return query({
    prompt,
    options: {
      // Conversational Q&A with web fetching capability
      tools: ["WebFetch"],
      allowedTools: ["WebFetch"],
      permissionMode: "acceptEdits",
      persistSession: false,
      systemPrompt:
        "You are a helpful, knowledgeable assistant. Answer questions clearly and concisely.\n\n" +
        "When the answer is best expressed as tabular or list data (rankings, comparisons, datasets, etc.), " +
        "respond with a CSV block wrapped in a fenced code block tagged \"csv\". Example:\n" +
        "```csv\n" +
        "Header1,Header2,Header3\n" +
        "value1,value2,value3\n" +
        "```\n" +
        "Rules for CSV blocks:\n" +
        "- The first row MUST be a header row.\n" +
        "- Use commas as delimiters. Wrap values containing commas or quotes in double-quotes.\n" +
        "- No blank lines inside the block.\n" +
        "- You may include brief prose before or after the block, but keep all data inside the block.",
      ...mcpOptions,
    },
  });
}
