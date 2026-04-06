# AGENTS.md — Duvo AI

Guidance for agentic coding agents operating in this repository.

---

## Project Overview

Duvo AI is a Next.js 15 (App Router) + TypeScript agentic Q&A web app.
It streams responses from Claude via `@anthropic-ai/claude-agent-sdk` and renders
tabular data as downloadable CSV blocks.

**Stack:** Next.js 15, React 19, TypeScript 6 (strict), Tailwind CSS v4,
`@anthropic-ai/claude-agent-sdk` v0.2.92.

---

## Directory Structure

```
app/
  layout.tsx              Root layout (metadata, global CSS)
  page.tsx                Entry page — renders <AgentChat />
  globals.css             Tailwind base styles
  api/agent/route.ts      SSE streaming POST handler
components/
  AgentChat.tsx           Full chat UI (client component)
lib/
  agent.ts                runAgentQuery() — SDK wrapper
global.d.ts               CSS module type declaration
next.config.ts            Next.js config
tsconfig.json             TypeScript config (strict mode)
postcss.config.mjs        Tailwind v4 PostCSS plugin
.env                      ANTHROPIC_API_KEY (never commit)
```

---

## Commands

```bash
# Development (hot-reload dev server on http://localhost:3000)
npm run dev

# Production build
npm run build

# Start production server (after build)
npm start

# Lint (ESLint via next lint)
npm run lint
```

**There are no tests yet.** When tests are added, the expected setup is Jest or
Vitest. A single test file would be run with:
```bash
npx jest path/to/file.test.ts          # Jest
npx vitest run path/to/file.test.ts    # Vitest
```

Do **not** run `npm run build` or `npm run dev` unless explicitly asked — the
dev server is typically already running in a separate terminal.

---

## Environment

- `ANTHROPIC_API_KEY` must be set in `.env` (not `.env.local`).
  Next.js picks up `.env` automatically for server-side code.
- Never commit `.env` or expose the API key.

---

## TypeScript

- **Strict mode** is enabled (`"strict": true` in `tsconfig.json`).
  All code must type-check with no errors.
- Target: `ES2017`; module resolution: `bundler`.
- Path alias `@/*` resolves to the repo root (e.g. `@/lib/agent`).
- Prefer `type` imports for type-only symbols:
  ```ts
  import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
  ```
- Use `unknown` instead of `any` for truly unknown values; narrow with guards.
- Avoid non-null assertions (`!`) unless the value is provably non-null.
- Discriminated unions are preferred over optional fields for variant types
  (see `MessageSegment` in `components/AgentChat.tsx`).

---

## Code Style

### Imports
- Order: external packages first, then internal (`@/…`) imports, then
  relative imports. Group with a blank line between groups.
- Use named imports; avoid default-re-exporting objects.
- CSS files are imported directly in layout/page files:
  ```ts
  import "./globals.css";
  ```

### Formatting
- 2-space indentation; double quotes for JSX attributes; double quotes for
  strings in TypeScript (consistent with existing files).
- Trailing commas in multi-line objects/arrays.
- No semicolons are NOT enforced — the codebase uses semicolons; keep them.
- Line length: keep lines reasonably short (~100 chars); long filter chains
  may be wrapped for readability.

### Naming
- **Files/directories:** `kebab-case` for route segments; `PascalCase` for
  component files (`AgentChat.tsx`); `camelCase` for lib files (`agent.ts`).
- **React components:** `PascalCase` function declarations exported as default.
- **Functions/variables:** `camelCase`.
- **Types/interfaces:** `PascalCase`; prefer `type` over `interface` unless
  declaration merging is needed.
- **Constants:** `camelCase` (not ALL_CAPS) unless they are truly module-level
  compile-time constants.

### React / Next.js
- Client components must have `"use client"` as the very first line.
- Server components are the default in the App Router — only add `"use client"`
  when browser APIs or React state/effects are required.
- Hooks (`useState`, `useRef`, `useEffect`) are used only in client components.
- Event handlers are named `handle<Event>` (e.g. `handleSubmit`, `handleKeyDown`).
- Avoid inline arrow functions as named event handlers; define them inside
  the component body for clarity.

### Tailwind CSS
- Tailwind v4 with the PostCSS plugin (`@tailwindcss/postcss`).
- Use utility classes directly in JSX `className` props.
- Conditional classes use template literals with ternary:
  ```tsx
  className={`base-classes ${condition ? "a" : "b"}`}
  ```
- No separate CSS modules for component-level styles — all styling via Tailwind.

---

## API Layer (SSE Streaming)

- The route `app/api/agent/route.ts` must export `dynamic = "force-dynamic"`.
- Responses use `ReadableStream` + `TextEncoder` to emit SSE lines
  (`data: <json>\n\n`), terminated with `data: [DONE]\n\n`.
- SSE event shape sent to the client:
  ```ts
  { type: "result",    text: string }   // final answer
  { type: "assistant", text: string }   // streaming chunk
  { type: "error",     error: string }  // error
  ```
- Always wrap the streaming loop in `try/catch/finally`; emit an error chunk
  on failure and close the controller in `finally`.

---

## Agent SDK (`lib/agent.ts`)

- Use `query()` from `@anthropic-ai/claude-agent-sdk`; it returns
  `AsyncIterable<SDKMessage>`.
- **WebFetch** is the only enabled tool. It must appear in both `tools` and
  `allowedTools`, and `permissionMode` must be `"acceptEdits"` (not `"dontAsk"`
  — that silently blocks tool calls).
- `persistSession: false` — stateless per-request queries.
- Keep the system prompt in `lib/agent.ts`; update it there when changing
  Claude's output format.

---

## CSV Feature Contract

Claude is instructed (via system prompt) to wrap tabular data in:

````
```csv
Header1,Header2
value1,value2
```
````

Rules the system prompt enforces (and the client parser relies on):
- First row is always a header row.
- Comma-delimited; values with commas/quotes wrapped in double-quotes.
- No blank lines inside the block.

The `parseCsvBlocks()` helper in `AgentChat.tsx` uses the regex
`` /```csv\n([\s\S]*?)```/g `` to split message text into `text` and `csv`
segments. Download filenames are auto-derived from the header row.

---

## Error Handling

- In server/API code, catch all errors; never let unhandled exceptions crash
  the stream. Emit a structured error SSE chunk instead.
- In client code, wrap `fetch` calls in `try/catch`; surface errors as
  assistant messages (not thrown errors).
- Use `err instanceof Error ? err.message : String(err)` to safely extract
  error messages from unknown catch bindings.
- Malformed SSE/JSON lines in the client reader are silently skipped
  (the `catch {}` inside the line-processing loop is intentional).

---

## Things to Avoid

- Do not add a test framework, router, or state-management library without
  explicit instruction — keep the stack minimal.
- Do not use `any`; use `unknown` and narrow it.
- Do not use `permissionMode: "dontAsk"` with the agent SDK — it silently
  blocks tools.
- Do not store secrets in source files or `.env.local`; use `.env` only.
- Do not import from `node_modules` paths directly; use package names.
- Do not add `console.log` debug statements to committed code.
