# calque mcp and calque export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any MCP agent can work calque's notes through `calque mcp`, `calque export` hands a design's notes to someone without calque as one folder, and nothing the user sees names Claude.

**Architecture:** The agent's side of the notes (describe, list, wait, answer) moves from `src/cli/feedback.ts` into `src/agent.ts`, which both the CLI and a hand-written stdio JSON-RPC server (`src/mcp.ts`) call. The export is a pure function from the feedback to a W3C annotation collection (`src/export.ts`) plus a writer that copies drawings and images and builds the report with the existing `buildReport`. Note placement on a sheet is the report's own code, exported for reuse.

**Tech Stack:** Node 20+, TypeScript run by `tsx` (no build step), zod 4 (`z.toJSONSchema` for tool schemas), vitest, playwright-core for the page tests.

**Spec:** `docs/2026-11-17-mcp-and-export-design.md`. Read it first; this plan argues from it.

## Global Constraints

- Work on the branch `mcp-and-export` (already cut from `main`, holding the design). One commit per task.
- Commit messages are one plain sentence, as in `git log` ("Icons instead of words in the toolbar and the report bar"), and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- After every task: `npm run typecheck` is clean and `npm test` passes.
- No new dependencies, runtime or dev.
- `feedback.json`'s format does not change. Replies stay `by: "claude"` in the file.
- `calque feedback`'s output does not change: `tests/feedback-cli.test.ts` passes unedited after Task 2.
- Nothing but JSON-RPC messages reaches `calque mcp`'s stdout. Logs and errors go to stderr.
- `src/page/*.js` stay plain ES modules with `// @ts-check`. Look and feel follows `CLAUDE.md`.
- Writes to notes go through `updateFeedback` and `feedback.ts`. Tests never hand-edit a `feedback.json` they didn't write as a fixture.
- Copy (README, tool descriptions, messages) is short plain sentences in the README's voice.

## Review Focus

Each line names the task whose tests pin it.

1. An agent sends `reply` or `list_notes` while its own `wait_for_notes` is still waiting: the other call answers at once and the wait carries on. Task 3.
2. A design name like `../a` or a note id that doesn't exist reaches a tool: an error result naming the designs, never a file outside the folder. Task 3.
3. Two messages arrive in one write to stdin, or one message is split across two writes: each is answered once, and stdout holds only JSON lines. Task 4.
4. A round's snapshot file has been deleted when the user exports: the export still writes, with a warning, and the affected notes point at the current drawing. Tasks 5 and 6.
5. The drawing is a PNG, not an SVG: its notes use a pixel `xywh=` selector and the PNG is copied byte for byte. Tasks 5 and 6.

---

### Task 1: Replies are labelled Agent

**Files:**
- Modify: `src/page/app.js` (`threadEl`, the `sentMessage` line in the send handler, the comment above `sentMessage`), `src/report.ts` (the thread entry in `renderReport`), `src/page/styles.css:630` and the report CSS (`rp-from-claude`), comments that say Claude in `src/feedback.ts`, `src/store.ts`, `src/server.ts`, `src/page/app.js`
- Test: `tests/page.test.ts:108,132,138`, `tests/report.test.ts`

- [ ] **Step 1: Change the tests to the new copy**

`tests/page.test.ts`: both `toBe("Sent round 1. Tell Claude: check feedback")` become `toBe("Sent round 1. Tell your agent: check feedback")`; the comment at line 132 says "what to tell the agent". Add, after a reply is shown on the page (where the page test already shows an answered note's thread, or after a `calque feedback reply` in that test): `expect(await page.locator(".thread .who").first().textContent()).toMatch(/^Agent(, in [0-9a-f]{7})?$/)`.

`tests/report.test.ts`, in the test that renders `feedback` (n1 has a reply with commit `18666e5abcdef`): `expect(html).toContain("Agent, 2026-11-13")` and `expect(html).not.toContain("Claude")`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/report.test.ts tests/page.test.ts`
Expected: the changed assertions fail on "Claude".

- [ ] **Step 3: Change the copy**

- Page: `Agent, in <sha7>` or `Agent`; "Tell your agent: check feedback".
- Report: `Agent, <day>`.
- Rename the classes `by-claude` → `by-agent` and `rp-from-claude` → `rp-from-agent`, in the code and the CSS together.
- Comments say "the agent".
- The stored `e.by === "claude"` checks stay as they are.

- [ ] **Step 4: Run all tests**

Run: `npm run typecheck && npm test`
Expected: all pass; `grep -rn "Claude" src tests | grep -v fonts` prints nothing.

- [ ] **Step 5: Commit**

`git commit -am "Replies are labelled Agent, so calque works the same whichever agent answers"`

---

### Task 2: The agent's side of the notes is one module

**Files:**
- Create: `src/agent.ts`, `src/version.ts`
- Modify: `src/cli/feedback.ts` (keeps argument parsing and printing only), `src/cli.ts` (`--version` uses `VERSION`)
- Test: `tests/agent.test.ts`; `tests/feedback-cli.test.ts` stays unedited

**Interfaces:**
- Produces, in `src/agent.ts`:
  - `describeNote(designsDir: string, design: string, n: Note): string`: moved unchanged.
  - `type Waiting = { found: { design: string; note: Note }[]; broken: string[] }`.
  - `waitingNotes(designsDir: string, design?: string): Waiting`: `broken` holds each `CorruptFeedbackError` message.
  - `anyWaiting(designsDir: string): boolean`: moved unchanged.
  - `class UnknownDesignError extends Error`, with the message `No design <name>. Designs: <a, b>`.
  - `answerNote(designsDir: string, design: string, id: string, r: { text: string; commit?: string; wontfix?: boolean }, now?: string): string`: returns `Answered <design> <id>.` or `Declined <design> <id>.`. Throws `UnknownDesignError`, `FeedbackError` or `CorruptFeedbackError`.
- Produces, in `src/version.ts`: `export const VERSION: string`, read from `package.json`.

- [ ] **Step 1: Write the failing tests**

`tests/agent.test.ts` uses the same fixture as `tests/feedback-cli.test.ts` (copy it; designs `a` and `b`, `a` holding sent `n2` and draft `n3`):
- `waitingNotes(root)` gives `found` = `[{ design: "a", note: { id: "n2" … } }]` (match on `id`) and `broken` = `[]`.
- `waitingNotes(root, "b").found` is `[]`.
- With `b/feedback.json` = `"{not json"`, `waitingNotes(root).broken[0]` contains `"is not valid feedback"` and `found` still holds n2.
- `answerNote(root, "a", "n2", { text: "Done.", commit: "abc" })` returns `"Answered a n2."`; `answerNote(root, "a", "n2", …)` again throws `FeedbackError`.
- `answerNote(root, "../a", "n2", { text: "x" })` throws `UnknownDesignError` with message `"No design ../a. Designs: a, b"`.
- `VERSION` equals `JSON.parse(readFileSync("package.json")).version`.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run tests/agent.test.ts`
Expected: fails, because `src/agent.ts` doesn't exist.

- [ ] **Step 3: Move the code**

The CLI's `list` prints `describeNote` blocks from `waitingNotes` and sends `broken` to `io.error`. `reply`/`wontfix` call `answerNote`, mapping `UnknownDesignError` to exit 2 and the other two errors to exit 1, as today.

- [ ] **Step 4: Run all tests**

Run: `npm run typecheck && npm test`
Expected: all pass, `tests/feedback-cli.test.ts` included, unedited.

- [ ] **Step 5: Commit**

`git commit -m "The agent's side of the notes is one module the CLI and an MCP server can share"`

---

### Task 3: An MCP server for the notes

**Files:**
- Create: `src/mcp.ts`
- Test: `tests/mcp.test.ts`

**Interfaces:**
- Consumes: `waitingNotes`, `anyWaiting`, `answerNote`, `describeNote`, `UnknownDesignError` (Task 2), `VERSION` (Task 2), `feedbackFilePath` and `resolveDesign` from `src/store.ts`.
- Produces:
  - `export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const`, newest first.
  - `export const INSTRUCTIONS: string`.
  - `export function createMcpServer(o: { designsDir: string; send: (msg: object) => void; everyMs?: number; maxWaitSeconds?: number }): { handle(line: string): Promise<void> }`. `handle` takes one line of stdin. Its promise settles once that message is answered, or straight away for a notification. Calls may overlap, and a pending `wait_for_notes` blocks nothing. The defaults are `everyMs = 300` and `maxWaitSeconds = 50`.

**Protocol, as the spec fixes it:**
- `initialize`: `{ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "calque", version: VERSION }, instructions: INSTRUCTIONS }`. `protocolVersion` is the client's when it is in `SUPPORTED_VERSIONS`, else `SUPPORTED_VERSIONS[0]`.
- `ping` → `{}`.
- `tools/list` → `{ tools }`.
- `tools/call`: an unknown tool gets JSON-RPC error `-32602`. Bad arguments and every `UnknownDesignError`, `FeedbackError` or `CorruptFeedbackError` come back as `{ content: [{ type: "text", text: <message> }], isError: true }`.
- `notifications/cancelled` with `params.requestId` stops that wait, and nothing is sent for it. Other notifications get nothing.
- An unknown method gets `-32601`. A line that isn't JSON gets `{ jsonrpc: "2.0", id: null, error: { code: -32700, … } }`.

**Tools:**
- Each tool's `inputSchema` is `z.toJSONSchema` of its zod object, without the `$schema` key.
- `list_notes` and `wait_for_notes` carry `annotations: { readOnlyHint: true }`.
- `list_notes { design?: string }`:
  - One text block per waiting note (`describeNote`), each followed by that note's images as `{ type: "image", data: <base64>, mimeType }`: the area screenshot first, then the rest in order.
  - An image over 1 MB, or one that would take the result past 4 MB in all, is left out. A text block says `Image too big to show here: <absolute path>`.
  - An unreadable image gets `Image missing: <path>`.
  - Each `broken` message becomes a text block.
  - With nothing waiting and nothing broken, the result is one text block, `No notes waiting.`.
  - A `design` that isn't one of the designs is an error result with the `UnknownDesignError` message.
- `wait_for_notes { timeout_seconds?: number }`: more than 0 and at most `maxWaitSeconds`, defaulting to `maxWaitSeconds`. It polls `anyWaiting` every `everyMs`, then answers as `list_notes`. On timeout it gives the normal result `No notes waiting yet. Call wait_for_notes again to keep waiting.`.
- `reply { design: string; id: string; text: string; commit?: string }` → the text `answerNote` returns.
- `decline { design: string; id: string; reason: string }` → `answerNote` with `wontfix: true`.

`INSTRUCTIONS` is exactly:

```
calque holds review notes a person pinned on drawings. When they press Send, the notes wait for you.

1. Call list_notes, or call wait_for_notes again and again to be told as soon as notes arrive. Each note gives the design, the view, the parts of the drawing under the pin, the position, the note's words, its images and the thread so far. Look at every image: the area screenshot is the part of the sheet the person pointed at, with that area outlined.
2. Fix the drawing in the project that owns it, re-render it and run that project's tests.
3. Commit the fix.
4. Call reply on each note with the commit and one or two plain sentences on what changed. To turn a note down, call decline with the reason.
5. If a note is unclear, reply with your question instead of a fix. The person answers by reopening the note.
6. Tell the person which notes you answered. Their review page picks up the new drawing and the replies by itself.
```

- [ ] **Step 1: Write the failing tests**

`tests/mcp.test.ts` uses the Task 2 fixture.
- Add `a/feedback/n2-area.png`: a valid 1×1 PNG, written from a base64 constant in the test.
- Point n2's images at it: `["feedback/n2-area.png", "feedback/n2-1.png"]`. Make `n2-1.png` a second small PNG.
- A helper `call(server, sent, msg)` sends `JSON.stringify(msg)` to `handle`, awaits it, and returns the message in `sent` with the same `id`.

The tests:
- **initialize** with `protocolVersion: "2025-06-18"`: the result's `protocolVersion` is `"2025-06-18"`, `capabilities` equals `{ tools: {} }`, `serverInfo.name` is `"calque"`, and `instructions` equals `INSTRUCTIONS`. With `"1999-01-01"`, `protocolVersion` is `"2025-11-25"`.
- **tools/list**:
  - the names are `["list_notes", "wait_for_notes", "reply", "decline"]`;
  - every `inputSchema.type` is `"object"` and has no `$schema`;
  - `reply`'s `inputSchema.required` is `["design", "id", "text"]`;
  - `list_notes.annotations.readOnlyHint` is `true`.
- **list_notes**:
  - `content[0].text` contains `"### a n2 (round 1)"` and `"tips too long"`;
  - `content[1]` is `{ type: "image", mimeType: "image/png", data: <the area PNG's base64> }`, and `content[2]` is the other PNG;
  - no block contains `"secret draft words"`.
- **list_notes `{ design: "b" }`**: `content` equals `[{ type: "text", text: "No notes waiting." }]`.
- **list_notes `{ design: "../a" }`**: `isError` is `true` and the text is `"No design ../a. Designs: a, b"`.
- **A big image:** with `n2-1.png` overwritten by 1.5 MB of bytes, its image block is gone and a text block contains `"Image too big to show here:"` and `join(root, "a", "feedback", "n2-1.png")`.
- **A broken design:** with `b/feedback.json` = `"{not json"`, `list_notes` still has n2's block, and one block contains `"is not valid feedback"`.
- **reply** `{ design: "a", id: "n2", text: "Shortened.", commit: "abc123" }`:
  - the text is `"Answered a n2."`;
  - `readFeedback(join(root, "a")).notes[0].thread[0]` matches `{ by: "claude", text: "Shortened.", commit: "abc123" }`;
  - a second identical call gives `isError: true` with text `"Can't reply to note n2: it is answered."`.
- **reply without `text`:** `isError: true`.
- **decline** `{ design: "a", id: "n2", reason: "Spec fixes it." }`: the text is `"Declined a n2."` and the status is `"wontfix"`.
- **wait_for_notes times out:**
  - `rmSync` a's feedback first;
  - with `{ timeout_seconds: 0.2 }` it answers within 1 s, without `isError`, with text `"No notes waiting yet. Call wait_for_notes again to keep waiting."`;
  - `{ timeout_seconds: 51 }` gives `isError: true`.
- **wait_for_notes wakes on Send:**
  - with no feedback in a, start a wait (`timeout_seconds: 5`, `everyMs: 20`) and don't await it;
  - after 100 ms, write the fixture with `updateFeedback(join(root, "a"), () => fixture)`;
  - the wait resolves within 2 s, and its first text contains `"### a n2"`.
- **Calls overlap (Review Focus 1):**
  - start a 5 s wait with nothing waiting;
  - `call` a `ping` and then a `list_notes`; both answer before the wait does;
  - then cancel the wait.
- **Cancel:**
  - start a wait with `id: 9`;
  - send `{ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 9 } }`;
  - the wait's `handle` promise settles within 1 s, and `sent` holds no message with `id: 9`.
- **Errors:**
  - `ping` → `result` equals `{}`;
  - `"frobnicate"` with an id → `error.code` is `-32601`;
  - the line `"{not json"` → `{ id: null, error: { code: -32700 } }`;
  - `notifications/initialized` and `notifications/whatever` → nothing in `sent`;
  - `tools/call` with `name: "nope"` → `error.code` is `-32602`.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run tests/mcp.test.ts`
Expected: fails, because `src/mcp.ts` doesn't exist.

- [ ] **Step 3: Implement `createMcpServer` in `src/mcp.ts`**

Each pending wait keeps an `AbortController` in a map keyed by request id, and `notifications/cancelled` aborts it. Images come from `feedbackFilePath(resolveDesign(...), rel)`, with the MIME type taken from the extension (`png`, `jpg`, `webp`). Every response is `{ jsonrpc: "2.0", id, result }` or `{ jsonrpc: "2.0", id, error: { code, message } }`.

- [ ] **Step 4: Run all tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "An MCP server gives any agent the notes, their images, and reply and decline"`

---

### Task 4: `calque mcp` on stdio, in the README, and tried in Claude Code

**Files:**
- Create: `src/cli/mcp.ts`
- Modify: `src/cli.ts` (the `mcp` command and its USAGE line), `package.json` (the script `"mcp": "node bin/calque.mjs mcp"`), `README.md` (Commands table; a new section "From an agent" after Commands)
- Test: `tests/mcp-cli.test.ts`

**Interfaces:**
- Consumes: `createMcpServer` (Task 3).
- Produces: `runMcp(designsDir: string, input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Promise<number>`. It resolves 0 when the input closes, once the messages already in hand have been answered or the waits cancelled.

- [ ] **Step 1: Write the failing tests**

`tests/mcp-cli.test.ts` spawns `node bin/calque.mjs --dir <root> mcp` with the Task 2 fixture.
- **Framing (Review Focus 3):**
  - one write holds `initialize` and `tools/list` joined by `\n`;
  - the next write is the first half of a `ping` line, and a third write is its other half plus `\n`;
  - stdout gives exactly three lines, each parsing as JSON with `jsonrpc: "2.0"`, with ids 1, 2 and 3;
  - closing stdin makes the process exit with code 0;
  - nothing in stdout fails to parse.
- **A missing folder:** `--dir <root>/nope mcp` exits 2, with stderr containing `"No folder"` and stdout empty.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run tests/mcp-cli.test.ts`
Expected: fails, because the command is unknown (exit 2 with the usage).

- [ ] **Step 3: Wire it up**

- `runMcp` uses `node:readline` over `input` and calls `handle` for each non-empty line without awaiting it. `send` writes `JSON.stringify(msg) + "\n"` to `output`.
- `cli.ts` adds `"mcp"` to the known commands and passes `process.stdin`/`process.stdout`. USAGE adds `  mcp                            serve the notes to an agent over MCP (stdio)`.

- [ ] **Step 4: README**

- Add a row to the Commands table: `calque mcp` ("serves the notes to an agent over MCP"). Task 6 adds the `calque export` row.
- Add a section "From an agent", saying any agent that speaks MCP can work the notes and listing its four tools in a sentence.
- Give the setup for:
  - Claude Code: `claude mcp add calque -- npx calque mcp --dir designs`;
  - Cursor: `.cursor/mcp.json`;
  - Codex: `~/.codex/config.toml`, `[mcp_servers.calque]`;
  - Windsurf: `~/.codeium/windsurf/mcp_config.json`.
- Check each config format against the agent's current docs, and say so in the commit body if one couldn't be checked.
- Replace the line "An agent that runs `calque feedback wait`…" with one that covers both ways in.

- [ ] **Step 5: Run all tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 6: Try it in Claude Code without changing the user's config**

- Copy `examples` to the scratchpad. Pin and send one note there, through the API of `npm run review -- --dir <copy> --port 0`, or by writing a fixture with `updateFeedback` in a one-off `npx tsx -e` script.
- Write a `--mcp-config` JSON file there that runs `node <repo>/bin/calque.mjs --dir <copy> mcp`.
- Run `claude -p --strict-mcp-config --mcp-config <file> --allowedTools "mcp__calque__list_notes,mcp__calque__reply" "List the calque notes, then reply to the first one with the text 'Seen.'"`.
- Expected: the output mentions the note, and the note in `<copy>/<design>/feedback.json` has an answer with the text "Seen." (read it with `npx tsx -e` and `readFeedback`).
- If `claude` isn't on PATH, say so in the report instead of skipping it silently.

- [ ] **Step 7: Commit**

`git commit -am "calque mcp serves the notes on stdio, and the README shows how to add it to an agent"`

---

### Task 5: The notes as W3C annotations

**Files:**
- Create: `src/export.ts`
- Modify: `src/report.ts`. Export `type Matrix`, `type Views = Partial<Record<"front" | "back", Matrix>>` and `placeNote`, replacing `renderReport`'s inner `place` with `placeNote`. Add the option `only` to `buildReport`.
- Test: `tests/export.test.ts`

**Interfaces:**
- Produces, in `src/report.ts`:
  - `placeNote(n: Note, views: Views): { tip?: { x: number; y: number }; rect?: [number, number, number, number] }`: the body of today's `place`.
  - `buildReport(designDir, design, opts: { round?; now; backHref?; look?; only?: (n: Note) => boolean })`: `only` filters `feedback.notes` before `renderReport`.
- Produces, in `src/export.ts`:
  - `type ExportSheet = { file: string; kind: DrawingKind; views: Views }`. `file` is the name inside the export folder.
  - `exportedNotes(f: FeedbackFile, round?: number): Note[]`: notes whose status isn't `draft`, kept to `round` when it is given.
  - `annotationCollection(input: { design: string; version: string; feedback: FeedbackFile; round?: number; now: ExportSheet; snapshot: (round: number) => ExportSheet | null }): Record<string, unknown>`.

**The shape, as decided here:**
- **The collection:**
  - `@context`: `["http://www.w3.org/ns/anno.jsonld", { "calque": "https://github.com/fzizzle/calque#" }]`;
  - `id`: `urn:calque:<design>`;
  - `type`: `"AnnotationCollection"`;
  - `label`: `"<design> notes"`;
  - `generator`: `{ type: "Software", name: "calque", homepage: "https://github.com/fzizzle/calque", "calque:version": version }`;
  - `"calque:round"` when `round` is given;
  - `total`;
  - `first`: `{ type: "AnnotationPage", startIndex: 0, items }`.
- **A note:**
  - `id`: `urn:calque:<design>:<note id>`;
  - `type`: `"Annotation"`, `motivation`: `"commenting"`;
  - `created`: the `sentAt` of the note's first round;
  - `creator`: `{ type: "Person", name: "User" }`.
  - `body`:
    - `{ type: "TextualBody", value, format: "text/plain", purpose: "commenting" }`, left out when the text is blank;
    - then one `{ type: "Image", id: "images/<name>", format, purpose: "describing", "calque:areaShot": <bool> }` for each image.
  - `"calque:status"`, `"calque:rounds"`, `"calque:view"`, `"calque:parts"`, `"calque:kind"` (`point`/`box`);
  - on a garment view, also `"calque:at"` or `"calque:box"` in garment mm.
- **The note's targets:**
  1. When `snapshot(r)` isn't null, where `r` is `round ?? n.rounds.at(-1)`: `{ source: sheet.file, selector, "calque:sheet": "round <r>" }`. The rect is `placedRect(n.target, placeNote(n, sheet.views))`.
  2. On a garment view, when `now.views` has that view: `{ source: now.file, selector, "calque:sheet": "now" }`, with the rect through `now.views`.
  3. A note with neither gets one target on `now`, from `placeNote(n, {})` (its stored sheet position).
  - For a point note, every target also has `"calque:point": [x, y]`, the placed tip.
- **The selector, by sheet kind,** with numbers rounded to 2 decimals:
  - `image`: `{ type: "FragmentSelector", conformsTo: "http://www.w3.org/TR/media-frags/", value: "xywh=<x>,<y>,<w>,<h>" }`;
  - `svg`: `{ type: "SvgSelector", value: '<svg xmlns="http://www.w3.org/2000/svg"><rect x="…" y="…" width="…" height="…"/></svg>' }`;
  - `pdf`: `{ type: "FragmentSelector", conformsTo: "http://tools.ietf.org/rfc/rfc3778", value: "page=1&viewrect=<x>,<y>,<w>,<h>" }`.
- **A reply:** each thread entry, at index `i`, follows its note.
  - `id`: `urn:calque:<design>:<note id>:<i+1>`;
  - `type`: `"Annotation"`, `motivation`: `"replying"`;
  - `target`: the note's id;
  - `body`: `{ type: "TextualBody", value, format: "text/plain" }`;
  - `created`: `at`;
  - `creator`: `{ type: "Person", name: "User" }` or `{ type: "Software", name: "Agent" }`;
  - `"calque:commit"` when the entry names one.

- [ ] **Step 1: Write the failing tests**

The fixture in `tests/export.test.ts`:
- rounds 1 and 2;
- `n1`: answered, front view, a point with `at: [50, -100]` and `sheetAt: [7, 8]`, rounds `[1]`, images `["feedback/n1-area.png", "feedback/n1-1.png"]`, and a thread of one agent reply with commit `"18666e5abcdef"`;
- `n2`: sent, a sheet box with `box` and `sheetBox` both `[10, 20, 30, 40]` (on the sheet the two are the same units, and `placeNote` reads `box`), rounds `[2]`;
- `n3`: a draft;
- `n4`: reopened (status `draft`, rounds `[1]`, thread `[{ by: "user", … }]`).

The sheets:
- `now = { file: "sketch.svg", kind: "svg", views: { front: { a: 0.2, b: 0, c: 0, d: 0.2, e: 110, f: 130 } } }`;
- `snapshot = r => ({ file: \`round-${r}.svg\`, kind: "svg", views: { front: { a: 0.1, b: 0, c: 0, d: 0.1, e: 100, f: 100 } } })`.

The tests:
- **exportedNotes:** `exportedNotes(feedback).map(n => n.id)` is `["n1", "n2"]`, and `exportedNotes(feedback, 2)` gives `["n2"]`.
- **The items:** `first.items` ids are `["urn:calque:a:n1", "urn:calque:a:n1:1", "urn:calque:a:n2"]`, `total` is 3, and `@context` and `type` are as above.
- **n1's targets:**
  - there are two;
  - the first has `source: "round-1.svg"` and `"calque:point"` `[105, 90]`;
  - the second has `source: "sketch.svg"` and `"calque:point"` `[120, 110]`;
  - both are `SvgSelector`s whose `value` contains `<rect`.
- **n1's body:**
  - `[0]` is a `TextualBody` with the note's text;
  - `[1]` is `{ id: "images/n1-area.png", "calque:areaShot": true, format: "image/png" }`;
  - `[2]` has `"calque:areaShot": false`.
- **n1's reply:** `motivation: "replying"`, `target: "urn:calque:a:n1"`, `creator.type: "Software"`, `"calque:commit": "18666e5abcdef"`.
- **n2:** one target, `source: "round-2.svg"`, whose selector value contains `x="10" y="20" width="20" height="20"`.
- **round 2:** the items are only n2's, and `"calque:round"` is 2.
- **A PNG** (Review Focus 5): with `now.kind` and the snapshots' `kind` set to `"image"` and no views, n2's selector is `{ type: "FragmentSelector", conformsTo: "http://www.w3.org/TR/media-frags/", value: "xywh=10,20,20,20" }`.
- **A PDF:** with kind `"pdf"`, the value is `"page=1&viewrect=10,20,20,20"`.
- **A missing snapshot** (Review Focus 4): with `snapshot = () => null`, n1 has one target on `"sketch.svg"` and n2 one on `"sketch.svg"` at its stored box.
- **buildReport `only`:** a design folder with an SVG drawing and this feedback, reported with `only: n => n.status !== "draft"`, gives HTML without `"secret"` text (give n3 and n4 the text `"secret draft"`) and with n1's text.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run tests/export.test.ts`
Expected: fails, because `src/export.ts` doesn't exist.

- [ ] **Step 3: Implement**

Do the `placeNote` refactor in `report.ts` first and run `npx vitest run tests/report.test.ts` (all pass). Then write `exportedNotes` and `annotationCollection`.

- [ ] **Step 4: Run all tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "A design's sent notes as a W3C Web Annotation collection"`

---

### Task 6: `calque export` writes the folder

**Files:**
- Modify: `src/export.ts` (`writeExport`, `ExportError`)
- Create: `src/cli/export.ts`
- Modify: `src/cli.ts` (the `export` command and its USAGE line), `package.json` (`"export": "node bin/calque.mjs export"`), `README.md` (the Commands row, and a short section "Handing notes to someone without calque" with the folder layout from the spec)
- Test: `tests/export.test.ts` (a second `describe`), `tests/export-cli.test.ts`

**Interfaces:**
- Consumes: `annotationCollection`, `exportedNotes` and `ExportSheet` (Task 5); `buildReport` with `only` (Task 5); `viewMatrices`, `drawingOf`, `snapshotOf`, `feedbackFilePath`, `sheetSvg`, `withoutScripts`, `readFeedback`; `VERSION`.
- Produces:
  - `class ExportError extends Error`.
  - `writeExport(designDir: string, design: string, outDir: string, opts: { round?: number; now: string; version: string }): { warnings: string[] }`.
  - `runExportCli(args: string[], io: CliIO, dirs: { designs: string; out: string }, now?: () => string): number`.

**What `writeExport` does:**
1. If `exportedNotes(f, round)` is empty, throw `ExportError("Nothing to export for <design>: no sent notes.")`. With `--round`, the message says `no sent notes in round <n>`.
2. If `outDir` exists and isn't empty: with `annotations.json` in it, `rmSync` it recursively. Without, throw `ExportError("<outDir> isn't empty and isn't an earlier export. Pick another --out.")` and touch nothing.
3. Copy the current drawing under its own name (left out with `--round`). Then copy each round's snapshot (the union of the exported notes' `rounds`, or only `round`) under its basename. An SVG goes through `withoutScripts(readFileSync(path, "utf8"))`; any other kind is copied byte for byte. A snapshot that is missing gets the warning `Round <n>'s drawing is missing; its notes point at the current drawing.`, and `snapshot(n)` returns null for it.
4. Copy each exported note's images to `images/<basename>`. A missing one gets the warning `Image missing: <rel>`.
5. Write `report.html` from `buildReport(designDir, design, { round, now, only: n => exportedNotes(f, round).includes(n) })`, comparing ids, and `annotations.json` from `annotationCollection` with 2-space indent. The views come from `viewMatrices(sheetSvg(drawing))` for SVG and PDF, and are `{}` for an image.

**What `runExportCli` does:**
- `calque export [<design> [--round <n>]] [--out <folder>]`, with `--round` only when a design is given. A usage error exits 2, and an unknown design exits 2 with `No design <name>. Designs: …`.
- With a design, it writes to `--out`, or to `<dirs.out>/<design>-notes`.
- With no design, it writes to `<--out or dirs.out>/<design>-notes` for each design. A design with no sent notes logs `<design>: no sent notes, skipped`.
- Each design written logs `<design>: <folder>`, and each warning goes to `io.error` as `<design>: <warning>`.
- It exits 1 if any `ExportError`, `ReportError`, `CorruptFeedbackError` or `DrawingError` occurred, or if a named design had nothing to export. Otherwise it exits 0.

- [ ] **Step 1: Write the failing tests**

`tests/export.test.ts`, `describe("writeExport")`, with a temp design `a`:
- `sketch.svg` is the report test's `DRAWING` plus `<script>alert(1)</script>`;
- `feedback/round-1.svg` and `feedback/round-2.svg` are copies of it;
- `feedback/n1-area.png` and `feedback/n1-1.png` hold PNG bytes;
- the feedback is Task 5's fixture.

The tests:
- **The folder:**
  - `readdirSync(out).sort()` is `["annotations.json", "images", "report.html", "round-1.svg", "round-2.svg", "sketch.svg"]`;
  - `images/` holds both PNGs, byte-identical;
  - no `.svg` in `out` contains `<script`;
  - `JSON.parse(annotations.json).first.items.length` is 3;
  - `report.html` contains `REPORT_CSP` and doesn't contain `"secret draft"`.
- **Round 1:** `writeExport(…, { round: 1 })` writes no `sketch.svg` and no `round-2.svg`.
- **An earlier export:** an `out` holding `annotations.json` and `stale.txt` is rewritten, and `stale.txt` is gone.
- **A foreign folder:** an `out` holding only `keep.txt` makes `writeExport` throw `ExportError`, and `keep.txt` is still there.
- **A missing snapshot:** with `feedback/round-1.svg` deleted, `warnings` contains `"Round 1's drawing is missing; its notes point at the current drawing."`, and n1's single target is on `sketch.svg`.
- **A PNG drawing** (Review Focus 5): with `sketch.png` (a PNG, round snapshots `round-N.png`) in place of the SVG, the copied `sketch.png` is byte-identical, and n2's selector is a `FragmentSelector` with `xywh=`.
- **No sent notes:** a design with only drafts throws `ExportError`.

`tests/export-cli.test.ts` (designs `a` with sent notes and `b` with none):
- `runExportCli([], io, { designs, out })` returns 0, `out/a-notes/annotations.json` exists, and the log has `"b: no sent notes, skipped"`;
- `["b"]` returns 1;
- `["zzz"]` returns 2;
- `["--round", "1"]` returns 2;
- `["a", "--out", custom]` writes into `custom` itself.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run tests/export.test.ts tests/export-cli.test.ts`
Expected: the new tests fail, because `writeExport` and `runExportCli` don't exist.

- [ ] **Step 3: Implement `writeExport` and `runExportCli`, and wire the command**

`cli.ts` adds `"export"` and calls `runExportCli(rest, undefined, { designs: designsDir, out: resolve("out/calque") })`. USAGE adds `  export [<design> [--round <n>]] [--out <folder>]   hand the notes to someone without calque`.

- [ ] **Step 4: Run all tests, and look at one export**

Run: `npm run typecheck && npm test`, then `npm run export -- --dir examples`.
Expected: all pass, and the export folder for each example design with sent notes opens: its `report.html` shows in a browser and its `annotations.json` parses. If an example design has no sent notes, it says so and skips it.

- [ ] **Step 5: Commit**

`git commit -am "calque export writes a folder with the drawings, the report and the notes as W3C annotations"`
