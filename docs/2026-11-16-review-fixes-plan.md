# Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every finding from the review of 2026-11-16: a drawing can no longer run script, the page stops losing or blocking work, and replied notes show the drawing as sent next to now.

**Architecture:** No new modules. Security is a Content-Security-Policy on the report and on every SVG the server sends, with the regex pass kept as a second line. Page changes stay in `src/page/app.js`, with their pure parts in `geometry.js` and `feedback.ts` so they are tested without a browser. Compare shows a round's snapshot as an `<image>`, which keeps its ids and scripts away from the page.

**Tech Stack:** Node 20+, TypeScript run by `tsx` (no build step), plain JS page with `// @ts-check`, zod, vitest, playwright-core driving the machine's Chromium.

**Spec:** There is no spec file. The spec is the review in the conversation of 2026-11-16, restated in full under "What this implements" below.

## What this implements

| # | Finding | Task |
|---|---|---|
| 1 | A drawing can run script in the report. Found while planning: a raw SVG (`sketch.svg`, a round's snapshot under `files/`) opened directly in a tab can too. | 2 |
| 2 | One browser test fails 4 runs in 6 | 1 |
| 3 | Enter in a note sends the whole round | 3 |
| 4 | A click inside a note's area selects it, so nothing can be pinned there | 4 |
| 5 | One blank draft blocks Send | 5 |
| 6 | An attached image can't be removed | 6 |
| 7 | A pin can't be moved or resized | 7 |
| 8 | Zooming in doesn't make the click area finer | 8 |
| 9 | No "Mark all done" | 9 |
| 10 | The report draws marks differently from the page | 10 |
| 11 | Round view shows a Send button about drafts; notes show through the phone footer; no image size check; three fetches don't re-check state | 11 |
| 12 | README says `review` opens the page; example notes are untracked; the follow-ups doc describes the old look | 12 |
| 13 | Before/after compare, on the page | 13 |
| 14 | Before/after compare, in the report | 14 |
| 15 | Code says "style" and "sketch" where the UI says "design" and "drawing" | 15 |

Not in this plan: the licence, `calque mcp`, the demo recording and the export format from `docs/market/2026-11-15-positioning.md`. The default folder stays `./styles` and the `sketchSnapshot` field stays in `feedback.json`: another project may depend on the first, and the second is the file format.

## Global Constraints

- Work on a branch `review-fixes` cut from `new-look`. One commit per task.
- Commit messages are one plain sentence, as in `git log` ("Icons instead of words in the toolbar and the report bar"), and end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- After every task: `npm run typecheck` is clean and `npm test` passes.
- The page has no build step: `src/page/*.js` stay plain ES modules with `// @ts-check` and JSDoc types.
- No new dependencies.
- Look and feel follows `CLAUDE.md`: colours, sizes and radii come from the tokens in `src/page/theme.css`; a new colour is a token there, mixed from the preset's five values. One filled button per place, the rest outlined (`.btn`). The raised key (`.well > button[aria-pressed="true"]`) is only for the chosen option in a group. Nothing new goes on the toolbar.
- Never rely on `system-ui` or `sans-serif`.
- UI copy is short, plain sentences in the page's existing voice ("Note 3 has been sent, so it stays.").
- Never edit a `feedback.json` by hand; tests write through `updateFeedback` or the API.
- Tasks 1–14 use the names the code has today (`style`, `sketch`). Task 15 renames them all at once.

## Review Focus

Each line names the task whose tests pin it.

1. A drawing whose handler the regex misses (an unquoted `onerror=`, an `<iframe srcdoc>` in a `<foreignObject>`) is opened as a report or as a raw SVG: no script runs. Task 2.
2. One image is removed while another is still uploading: the other image survives. Task 6.
3. Move is started and then abandoned (Escape, another design, another round): the next click pins a new note and the old note stays where it was. Task 7.
4. Send is pressed with only blank drafts, or with blank and written drafts mixed: blank drafts are never sent and never deleted. Task 5.
5. A round's snapshot file is missing when the user asks to compare: the page says so and the report shows only "Now"; neither throws. Tasks 13 and 14.

---

### Task 1: The report popup test waits for the report

**Files:**
- Modify: `tests/page.test.ts:280-281`

- [ ] **Step 1: Confirm the failure**

Run: `for i in 1 2 3 4 5 6; do npx vitest run tests/page.test.ts 2>&1 | grep -E "Tests "; done`
Expected: some runs show `1 failed | 7 passed`.

- [ ] **Step 2: Wait for the popup's real address**

The popup opens blank and is navigated afterwards (`app.js`, the `ui.report` click handler). Replace `await report.waitForLoadState();` with:

```ts
await report.waitForURL(/\/report/);
await report.waitForLoadState();
```

- [ ] **Step 3: Verify**

Run the loop from Step 1 with 10 iterations.
Expected: `8 passed (8)` every time.

- [ ] **Step 4: Commit**

`git commit -m "The report test waits for the report, not for the blank tab"`

---

### Task 2: A drawing can't run script

**Files:**
- Modify: `src/drawing.ts` (`withoutScripts`), `src/report.ts` (`renderReport`), `src/server.ts` (`sendFile`, the `GET sketch.svg` case)
- Test: `tests/drawing.test.ts`, `tests/report.test.ts`, `tests/server.test.ts`, `tests/page.test.ts`

**Interfaces:**
- Produces: `export const REPORT_CSP: string` from `src/report.ts`; `const SVG_CSP` (not exported) in `src/server.ts`.

- [ ] **Step 1: Write the failing tests**

`tests/drawing.test.ts`, in "drops scripts and handlers from a drawing", add:

```ts
const fo = withoutScripts('<svg><foreignObject width="1" height="1"><iframe srcdoc="x"></iframe></foreignObject><rect/></svg>');
expect(fo).toBe("<svg><rect/></svg>");
```

`tests/report.test.ts`: in "is one self-contained page…" replace the `not.toMatch(/<script|<link|…/)` line with:

```ts
expect(html).not.toMatch(/<link|src="http|href="http|onclick=/);
expect(html.match(/<script/g)).toHaveLength(1);
expect(html).toContain(`<head>\n<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}"/>`);
expect(REPORT_CSP).toMatch(/^default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'sha256-[A-Za-z0-9+/=]+'; base-uri 'none'; form-action 'none'$/);
```

`tests/server.test.ts`, new test "an SVG is sent sandboxed": after a note is sent (so `feedback/round-1.svg` exists), `GET /api/styles/a/sketch.svg` and `GET /api/styles/a/files/feedback/round-1.svg` both answer with a `content-security-policy` header equal to `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; sandbox` and `x-content-type-options: nosniff`.

`tests/page.test.ts`, new test "a drawing can't run script in the report or on its own":

```ts
mkdirSync(join(root, "evil"));
writeFileSync(
  join(root, "evil", "sketch.svg"),
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect width="420" height="297" fill="#eee"/>' +
    '<foreignObject width="10" height="10"><iframe xmlns="http://www.w3.org/1999/xhtml" srcdoc="&lt;script&gt;parent.document.title=\'PWNED\'&lt;/script&gt;"></iframe></foreignObject>' +
    "<image href=\"nope.png\" onerror=document.title='PWNED' /></svg>",
);
await page.goto(`${base}/api/styles/evil/report`);
await page.waitForTimeout(500);
expect(await page.title()).toBe("evil review report");
// The one script the report does carry still runs: the print button.
await page.evaluate(() => { window.print = () => { document.title = "printed"; }; });
await page.click("#rp-print");
expect(await page.title()).toBe("printed");
// A round's snapshot is served as the file is, so only the sandbox stands between it and the page's origin.
mkdirSync(join(root, "evil", "feedback"));
writeFileSync(
  join(root, "evil", "feedback", "round-1.svg"),
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>document.documentElement.setAttribute("data-pwned", "1")</script></svg>',
);
await page.goto(`${base}/api/styles/evil/files/feedback/round-1.svg`);
await page.waitForTimeout(500);
expect(await page.locator("svg[data-pwned]").count()).toBe(0);
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/drawing.test.ts tests/report.test.ts tests/server.test.ts tests/page.test.ts`
Expected: the four new or changed tests fail; the page test's first title is `PWNED`. (With only the report fixed, it fails later, on `svg[data-pwned]`.)

- [ ] **Step 3: `withoutScripts` also drops `<foreignObject>`**

In `src/drawing.ts`, remove `<foreignObject …>…</foreignObject>` and the self-closing form, case-insensitively, as the page already does in `showSketch`.

- [ ] **Step 4: The report carries its policy**

In `src/report.ts`:
- `const PRINT_SCRIPT = 'document.getElementById("rp-print").addEventListener("click",()=>print())';`
- `REPORT_CSP` is the string the test pins, with the hash `createHash("sha256").update(PRINT_SCRIPT).digest("base64")` from `node:crypto`.
- The `<meta http-equiv="Content-Security-Policy">` is the first thing in `<head>`.
- The print button gets `id="rp-print"` and loses `onclick`. `<script>${PRINT_SCRIPT}</script>` goes just before `</body>`.

A hash, not a nonce: the output stays the same from run to run, and it works in a report written to a file.

- [ ] **Step 5: The server sends every SVG sandboxed**

In `src/server.ts`, `SVG_CSP` is the string the test pins. `sendFile` adds it when the file's extension is `.svg`, and adds `x-content-type-options: nosniff` always. The `GET sketch.svg` case adds both. A response header's policy applies only when the SVG is opened as a document, so the page's own `fetch` of the drawing is unaffected.

- [ ] **Step 6: Run the tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 7: Commit**

`git commit -m "A drawing can't run script in the report or when opened on its own"`

---

### Task 3: Enter finishes a note, Ctrl+Enter sends

**Files:**
- Modify: `src/page/app.js` (`draftArea`, the document `keydown` handler, the hint in `noteEl`), `src/page/index.html` (`#send`), `README.md`
- Test: `tests/page.test.ts`

- [ ] **Step 1: Write the failing test**

"Enter finishes a note and Ctrl+Enter sends the round":

```ts
await open("tee");
const a = await onFront(0.3, 0.3);
await page.mouse.click(a.x, a.y);
await page.keyboard.type("one");
await page.keyboard.press("Enter");
const first = page.locator('.note textarea[data-id="n1"]');
expect(await first.evaluate((el) => el === el.ownerDocument.activeElement)).toBe(false);
expect(await first.inputValue()).toBe("one");
await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("one");
expect(readFeedback(join(root, "tee")).rounds).toEqual([]);

const b = await onFront(0.6, 0.6);
await page.mouse.click(b.x, b.y);
await page.keyboard.type("two");
await page.keyboard.press("Shift+Enter");
await page.keyboard.type("more");
expect(await page.locator('.note textarea[data-id="n2"]').inputValue()).toBe("two\nmore");
await page.keyboard.press("Control+Enter");
await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(2);
expect(readFeedback(join(root, "tee")).rounds).toHaveLength(1);
expect(await page.locator(".note-hint").count()).toBe(0);
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/page.test.ts -t "Enter finishes"`
Expected: FAIL, the first Enter sends a round.

- [ ] **Step 3: Change the keys**

In `src/page/app.js`:
- Add `function trySend()`: when `!ui.send.disabled && state.mode === "now"`, call `sendNotes().catch(() => {})`.
- `draftArea` keydown, still ignoring `e.isComposing`: Ctrl or ⌘ with Enter → `preventDefault()`, `trySend()`. Plain Enter → `preventDefault()`, `ta.blur()`. Shift+Enter is left to the browser. `ta.enterKeyHint = "done"`.
- Document `keydown`, after the `isTyping` return: Ctrl or ⌘ with Enter → `preventDefault()`, `trySend()`.
- The reopen box is unchanged: Enter there reopens, which can be taken back by sending or not.
- The draft hint reads: `Enter finishes the note, Shift+Enter starts a new line. Ctrl+Enter sends.`

In `src/page/index.html`, `#send` gets `title="Send the notes (Ctrl+Enter)"`. In `README.md`, the Send bullet gains "(or Ctrl+Enter)" and a line "Enter finishes a note; Shift+Enter starts a new line."

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npx vitest run tests/page.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Enter finishes a note; Ctrl+Enter sends the round"`

---

### Task 4: Only a note's badge picks it

**Files:**
- Modify: `src/page/styles.css` (the `.review-pin` rules, about line 726)
- Test: `tests/page.test.ts`

- [ ] **Step 1: Write the failing test**

"a note can be pinned inside another note's area":

```ts
await open("tee");
const a = await onFront(0.3, 0.3);
const b = await onFront(0.7, 0.7);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
await page.mouse.move(b.x, b.y, { steps: 5 });
await page.mouse.up();
await expect.poll(() => page.locator(".note").count()).toBe(1);
await page.keyboard.type("the whole body");
const mid = await onFront(0.5, 0.5);
await page.mouse.click(mid.x, mid.y);
await expect.poll(() => page.locator(".note").count()).toBe(2);
expect(readFeedback(join(root, "tee")).notes[1].target.kind).toBe("point");
await page.locator('.review-pin[data-id="n1"] .head').click();
await expect.poll(() => page.locator('.note[data-id="n1"]').getAttribute("class")).toContain("is-selected");
expect(await page.locator(".note").count()).toBe(2);
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/page.test.ts -t "inside another"`
Expected: FAIL, the note count stays 1.

- [ ] **Step 3: Let clicks through the area**

In `src/page/styles.css`: `.review-pin .area` and `.review-pin .spot` get `pointer-events: none`; `cursor: pointer` moves from `.review-pin` to `.review-pin .head`. No change to `app.js`: its handlers already look for the nearest `.review-pin` of whatever was hit, and now only the badge can be hit.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/page.test.ts`
Expected: all pass, including "Delete removes the note picked on the drawing…", which clicks `.head`.

- [ ] **Step 5: Commit**

`git commit -m "Only a note's badge picks it, so a note can be pinned inside an area"`

---

### Task 5: Blank drafts don't block Send

**Files:**
- Modify: `src/feedback.ts` (`sendDrafts`, new `isBlank`, `isAreaShot` moves here), `src/store.ts` (re-export `isAreaShot`), `src/report.ts` (`hasContent`), `src/page/app.js` (`updateSend`, `sendNotes`)
- Test: `tests/feedback.test.ts`, `tests/page.test.ts`

**Interfaces:**
- Produces, from `src/feedback.ts`: `export const isAreaShot: (path: string) => boolean` (moved unchanged from `store.ts`, which keeps exporting it) and `export function isBlank(n: Note): boolean`. A note is blank when its text is empty or whitespace, its thread is empty and it has no image other than its area screenshot.

- [ ] **Step 1: Write the failing tests**

`tests/feedback.test.ts`:

```ts
it("sendDrafts leaves blank drafts behind", () => {
  const blank = { ...note("n2", "draft"), text: "  ", images: ["feedback/n2-area.png"] };
  const picture = { ...note("n3", "draft"), text: "", images: ["feedback/n3-area.png", "feedback/n3-1.png"] };
  const { file: f } = sendDrafts(file(note("n1", "draft"), blank, picture), NOW);
  expect(f.notes[0]).toMatchObject({ status: "sent", round: 1 });
  expect(f.notes[1]).toEqual(blank);
  expect(f.notes[2]).toMatchObject({ status: "sent", round: 1 });
  expect(code(() => sendDrafts(file(blank), NOW))).toBe("empty");
});

it("isBlank: no words, no conversation, no image of the user's own", () => {
  expect(isBlank({ ...note("n1", "draft"), text: " \n" })).toBe(true);
  expect(isBlank({ ...note("n1", "draft"), text: "", thread: [{ by: "user", at: NOW, text: "still wrong" }] })).toBe(false);
});
```

`tests/page.test.ts`, "a blank note stays behind when the rest are sent": pin at `onFront(0.3, 0.3)` and type nothing; pin at `onFront(0.6, 0.6)` and type `hem too long`; expect `#send` to read `Send 1 note`; click it; expect one `.note[data-status="sent"]`, one `.note[data-status="draft"]`, and `#sentText` to contain `1 blank note left as a draft`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/feedback.test.ts tests/page.test.ts`
Expected: the three fail (`isBlank` is not exported; the button reads `Note 1 has no text yet`).

- [ ] **Step 3: Implement**

- `src/feedback.ts`: add `isAreaShot` and `isBlank`. `sendDrafts` sends only drafts that aren't blank, and throws `FeedbackError("empty", "Nothing to send.")` when there are none.
- `src/store.ts`: `export { isAreaShot } from "./feedback";` in place of its own definition.
- `src/report.ts`: `hasContent(n)` becomes `!isBlank(n)`.
- `src/page/app.js`: a local `isBlank(n)` with the same rule. `updateSend` counts the drafts that aren't blank: none → disabled, `Nothing to send`; otherwise `Send N note(s)`. `sendNotes` counts the blank drafts before sending and writes `Sent round N. K blank note(s) left as a draft. Tell Claude: check feedback`, leaving the middle sentence out when K is 0 ("1 blank note left as a draft", "2 blank notes left as drafts").

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Blank notes stay behind as drafts instead of blocking Send"`

---

### Task 6: Remove an attached image

**Files:**
- Modify: `src/server.ts` (new route), `src/store.ts` (new `removeFeedbackFile`), `src/page/app.js` (`imagesEl`, new `removeImage`), `src/page/styles.css` (`.note-images`), `README.md`
- Test: `tests/server.test.ts`, `tests/page.test.ts`

**Interfaces:**
- Produces: `DELETE /api/styles/<design>/notes/<id>/images/<file name>` → `204`. `404` when the note has no such image or the name is its area screenshot; `409` when the note is not a draft.
- Produces, from `src/store.ts`: `export function removeFeedbackFile(styleDir: string, rel: string): void`. Removes `feedback/<name>` when `feedbackFilePath` resolves it; does nothing otherwise.

A route of its own, not `PATCH images`: a patch carries the whole list, so one sent while another image is uploading would drop the new image.

- [ ] **Step 1: Write the failing tests**

`tests/server.test.ts`, "removes one image from a draft and its file with it": make a note; upload two PNGs (`feedback/n1-1.png`, `feedback/n1-2.png`) and an area screenshot; `DELETE …/notes/n1/images/n1-1.png` → 204; the note's images are `["feedback/n1-area.png", "feedback/n1-2.png"]`; `feedback/n1-1.png` no longer exists and `feedback/n1-2.png` does. Then `DELETE …/images/n1-area.png` → 404, `DELETE …/images/nope.png` → 404, and after `POST send`, `DELETE …/images/n1-2.png` → 409 with the file still there.

`tests/page.test.ts`, "an attached image can be removed": pin a note and type `see this`; attach from the test with `fetch(`${base}/api/styles/tee/notes/n1/images`, { method: "POST", headers: { "content-type": "image/png" }, body: png(40, 40) })`; poll until `.note-images img` count is 1; click `.note-image-remove`; poll until the count is 0 and the note on disk has only its area screenshot.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/server.test.ts tests/page.test.ts`
Expected: the DELETE answers 404 for every case; no `.note-image-remove` exists.

- [ ] **Step 3: The server route**

In `src/server.ts`, before the `switch`'s fall-through 404, handle `DELETE` with `rest = ["notes", id, "images", name]`. Inside one `updateFeedback`: find the note; refuse a non-draft with `FeedbackError("wrong-status", …)`; refuse a path not in `note.images`, or an area screenshot, with `FeedbackError("not-found", `No image ${name} on note ${id}.`)`; `editDraft` with the list less that path. After the update returns, `removeFeedbackFile`.

- [ ] **Step 4: The page**

In `src/page/app.js`, `imagesEl` wraps each image in `<span class="note-image">`. For a draft with an empty thread it adds `<button type="button" class="note-image-remove" title="Remove image" aria-label="Remove image K from note N">` holding the 24-unit × icon (`<path d="M6 6l12 12M18 6 6 18"/>`). `removeImage(n, path)` sends the DELETE through `track(api(…))`, drops the path from the local note and calls `renderNotes()`.

In `src/page/styles.css`: `.note-image` is `position: relative`. `.note-image-remove` is an 18 px round button at the thumbnail's top right, `background: var(--key)`, `color: var(--ink)`, `box-shadow: var(--shadow-key)`, with the icon stroked like `.tool svg`.

`README.md`: the paste bullet gains "Remove one with the × on its thumbnail."

- [ ] **Step 5: Run the tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 6: Commit**

`git commit -m "An attached image can be removed from a draft"`

---

### Task 7: Move a draft note

**Files:**
- Modify: `src/page/app.js` (`state`, `actionsEl`, the sheet's `pointerdown` and `pointerup`, the document `keydown`, `loadStyle`, `setMode`, `removeNote`), `README.md`
- Test: `tests/page.test.ts`

One mechanism covers moving, resizing and changing a point into an area: the note's **Move** button arms the next click or drag on the drawing to place that note instead of pinning a new one. The server needs nothing: `PATCH notes/:id` already takes a `target`.

**Interfaces:**
- Produces in `app.js`: `state.moving: string | null`; `startMove(n: Note): void`; `cancelMove(): void`; `retarget(id: string, target: Target): Promise<Target>`, which resolves to the target the note had before.

- [ ] **Step 1: Write the failing tests**

"Move puts a draft note somewhere else, and Undo puts it back":

```ts
await open("tee");
const a = await onFront(0.3, 0.3);
await page.mouse.click(a.x, a.y);
await page.keyboard.type("collar");
await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("collar");
const before = readFeedback(join(root, "tee")).notes[0].target;
await page.click("text=Move");
expect(await page.locator("#matMessage").textContent()).toBe("Click or drag where note 1 should go. Esc cancels.");
const b = await onFront(0.6, 0.6);
const c = await onFront(0.8, 0.8);
await page.mouse.move(b.x, b.y);
await page.mouse.down();
await page.mouse.move(c.x, c.y, { steps: 5 });
await page.mouse.up();
await expect.poll(() => readFeedback(join(root, "tee")).notes[0].target.kind).toBe("box");
const after = readFeedback(join(root, "tee"));
expect(after.notes).toHaveLength(1);
expect(after.notes[0]).toMatchObject({ id: "n1", text: "collar", images: ["feedback/n1-area.png"] });
expect(await page.locator("#matMessage").isHidden()).toBe(true);
await page.click("#undo");
await expect.poll(() => readFeedback(join(root, "tee")).notes[0].target).toEqual(before);
```

"Escape gives up a move": pin a note, type `collar`, click **Move**, press Escape; the mat message is hidden; a click at `onFront(0.6, 0.6)` makes a second note, and `n1`'s target is unchanged.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/page.test.ts -t "ove"`
Expected: FAIL, there is no Move button.

- [ ] **Step 3: Implement**

- `actionsEl`: a draft with an empty thread gets `button("Move", () => startMove(n))` before Delete.
- `startMove`: sets `state.moving`, shows annotations if they are hidden, and calls `setMatMessage(`Click or drag where note ${no} should go. Esc cancels.`)`.
- `cancelMove`: clears `state.moving` and the mat message. Called from Escape (ahead of deselecting), `loadStyle`, `setMode`, and `removeNote` when the removed note is the one being moved.
- Sheet `pointerdown`: while `state.moving`, a badge doesn't select; the press starts a drag like any other.
- Sheet `pointerup`: with a target and `state.moving` set, call `moveNote(state.moving, target)` instead of `createNote`. No target (a click off the garment) leaves the move armed.
- `retarget(id, target)`: `PATCH` the target, `replaceNote`, `track(saveAreaShot(note))` so the agent's screenshot follows, `renderNotes()`, `drawOverlay()`.
- `moveNote`: `cancelMove()`, then `remember(moved(id, await retarget(id, target)))`. `moved(id, back)` is a `Step` whose `run` retargets to `back` and returns the opposite step, or `null` when the note is gone or no longer a never-sent draft.

`README.md`: add "**Move** on a draft note lets you click or drag again to place it somewhere else."

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npx vitest run tests/page.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "A draft note can be moved: click or drag again to place it"`

---

### Task 8: The click area follows the zoom

**Files:**
- Modify: `src/page/geometry.js` (`clickSize`, `shotRegion`), `src/page/app.js` (`state.clickSize` goes; `pointTarget`, `updateHover`, `shotPng`, `layout`)
- Test: `tests/drawing.test.ts`, `tests/geometry.test.ts`, `tests/page.test.ts`

**Interfaces:**
- Changes: `clickSize(sheetWidth: number, zoom = 1): [number, number] | undefined`. The area is `28 × 20` scaled by `sheetWidth / 420` and divided by `Math.max(1, zoom)`, rounded to 2 places. `undefined` when the width isn't positive, or for an A3 sheet at zoom 1 (so those notes are stored as they always were).
- Changes: `shotRegion(target: Target, min: readonly [number, number] = [8, 8]): Rect`. The region is never smaller than `min`.

On screen the area is then the same size at any zoom: what is under the outline is what the note captures.

- [ ] **Step 1: Write the failing tests**

`tests/drawing.test.ts`, in "labels and click areas for a plain drawing":

```ts
expect(clickSize(420, 1)).toBeUndefined();
expect(clickSize(420, 0.5)).toBeUndefined();
expect(clickSize(420, 4)).toEqual([7, 5]);
expect(clickSize(840, 2)).toEqual([28, 20]);
```

`tests/geometry.test.ts`, in "captures a fixed area around a click…":

```ts
const fine = { ...p, size: [7, 5] as [number, number] };
// 7 × 5 round (100, 50), plus the margin, but never under 8 a side
const [fx, fy, fw, fh] = shotRegion(fine);
expect([fx, fy, fw, fh].map((v) => Math.round(v * 10) / 10)).toEqual([95.8, 46, 8.4, 8]);
expect(shotRegion(fine, [28, 20])).toEqual([86, 40, 28, 20]);
```

`tests/page.test.ts`, "zoomed in, a click captures a smaller area": open `tee`; click `#zoomIn` once (150 %; the `+` key would go to the design picker, which still has the focus); click at `onFront(0.5, 0.5)`, measured after the zoom; the note's target has `size[0]` close to `18.67` and `size[1]` close to `13.33` (`toBeCloseTo(…, 1)`).

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/drawing.test.ts tests/geometry.test.ts tests/page.test.ts`
Expected: the three fail.

- [ ] **Step 3: Implement**

- `geometry.js`: the two signatures above.
- `app.js`: drop `state.clickSize`. A helper `clickNow()` returns `clickSize(state.svg?.viewBox.baseVal?.width ?? 0, state.zoom)`; `pointTarget` and `updateHover` use it. `layout()` ends with `scheduleHover()` so the outline resizes as you zoom.
- `shotPng` calls `shotRegion(target, clickSize(sheetWidth) ?? CLICK_AREA)`: the agent's screenshot never shows less than the standard area, with the smaller captured area outlined inside it.

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Zoomed in, a click captures a smaller area"`

---

### Task 9: Mark all done

**Files:**
- Modify: `src/page/app.js` (`GROUPS`, `renderNotes`, new `markAllDone`), `src/page/styles.css` (`.group > h2`)
- Test: `tests/page.test.ts`

- [ ] **Step 1: Write the failing test**

"Mark all done closes every answered note", in this order:

1. Pin and type two notes, then send.
2. Answer `n1` from the test: `updateFeedback(dir, (f) => reply(f, "n1", { text: "Done." }, now))`. Poll until one `.note[data-status="answered"]`.
3. `text=Mark all done` has count 0: a single note has its own button.
4. Answer `n2` the same way. Poll until two answered notes.
5. Click `text=Mark all done`. Poll until two `.note[data-status="done"]`.
6. Both notes on disk are `done`, and `text=Mark all done` has count 0 again.

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/page.test.ts -t "Mark all done"`
Expected: FAIL, no such button.

- [ ] **Step 3: Implement**

- The "Waiting for you" entry in `GROUPS` gets `bulk: true`.
- In `renderNotes`, when a group has `bulk` and more than one note, its heading ends with `button("Mark all done", () => markAllDone().catch(() => {}))`. The heading is rebuilt when its count changes, which is when the button's presence can change.
- `markAllDone()`: take `visibleNotes()` with status `answered` at the moment of the click; `POST …/done` for each in turn, `replaceNote` with each answer; stop at the first failure (the status line already says why); in `finally`, `renderNotes()` and `drawOverlay()`.
- `styles.css`: `.group > h2 .btn { margin-left: 8px; align-self: center; }`.

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npx vitest run tests/page.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Mark all done, for when several replies arrive at once"`

---

### Task 10: The report draws marks as the page does

**Files:**
- Modify: `src/report.ts` (`marks`, `closeUp`, `REPORT_CSS`)
- Test: `tests/report.test.ts`

On the page every note is a tinted area with a solid outline, its number badge on the top-right corner and a dot on the clicked spot. The report draws an area only for a drag, dashed, with the badge top-left or on the point itself.

- [ ] **Step 1: Change the test**

In "places marks from garment mm on the current sketch…", keep the two existing assertions (the dot at `cx="120" cy="110"`, the box at `x="310" y="130" width="20" height="10"`) and add:

```ts
// n1's click area, 28 × 20 round the point, with its badge on the top-right corner
expect(html).toContain('x="106" y="100" width="28" height="20"');
expect(html).toContain('class="rp-mark rp-answered rp-pin" cx="134" cy="100"');
// n2's badge on its box's top-right corner
expect(html).toContain('class="rp-mark rp-draft rp-pin" cx="330" cy="130"');
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/report.test.ts -t "places marks"`
Expected: FAIL on the three new lines.

- [ ] **Step 3: Implement**

- `marks(n, p, r, u)`: one `rect` with class `rp-mark rp-box rp-<status>` over `placedRect(n.target, p)` for every note; a dot of radius `0.9 * u` with class `rp-mark rp-dot rp-<status>` at `p.tip` when there is one; the badge circle and its number at `(x2, y1)`.
- `closeUp`: the dashed area for every note, not only a drag.
- `REPORT_CSS`: in the overview (`.rp-sheet`), `.rp-box` has a solid outline and a fill of the note's colour at 13 %; done and declined notes keep a dashed outline and a 6 % fill, as on the page. `.rp-dot` is filled with the note's colour. In a close-up (`.rp-close`) the area stays dashed and unfilled.

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npx vitest run tests/report.test.ts tests/drawing.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "The report marks a note as the page does: its area, its dot, its badge"`

---

### Task 11: Four small page fixes

**Files:**
- Modify: `src/page/app.js` (`updateSend`, `attachImages`, `refreshSketch`, `refreshFeedback`, `setMode`), `src/page/theme.css` (new token), `src/page/styles.css` (the small-screen `.send`)
- Test: `tests/page.test.ts`

- [ ] **Step 1: Write the failing tests**

(a) In "pin, type, send, see the reply arrive, reopen", after the Round 1 assertions: `expect(await page.locator("#send").isHidden()).toBe(true);` then click `#rounds >> text=Now` and expect it visible. (Plain `text=Now` would hit the mat's "Switch to Now to add notes.")

(b) "an image over 10 MB is refused on the page": pin a note, then drop an 11 MB file on its textarea:

```ts
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.items.add(new File([new Uint8Array(11 * 1024 * 1024)], "huge.png", { type: "image/png" }));
  document.querySelector(".note textarea")!.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
});
await expect.poll(() => page.locator("#status").textContent()).toBe("huge.png is over 10 MB. Attach a smaller one.");
expect(await page.locator(".note-images img").count()).toBe(0);
```

(c) "a round's drawing that arrives late doesn't replace the one on screen": pin, type and send a note; then

```ts
await page.route("**/sketch.svg?round=1", async (route) => {
  await new Promise((r) => setTimeout(r, 400));
  await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect id="late" width="1" height="1"/></svg>' });
});
await page.click("#rounds >> text=Round 1");
await page.click("#rounds >> text=Now");
await page.waitForTimeout(800);
expect(await page.locator("#sheet #late").count()).toBe(0);
expect(await page.locator("#sheet svg #front").count()).toBe(1);
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/page.test.ts`
Expected: the three fail. In (b) the status reads `Too large.`; in (c) `#late` is on the sheet.

- [ ] **Step 3: Implement**

- `updateSend`: `ui.send.hidden = state.mode !== "now"`, and the sent line is hidden outside "now".
- `attachImages`: a file over `10 * 1024 * 1024` bytes is skipped with `showStatus(`${f.name || "That image"} is over 10 MB. Attach a smaller one.`, true)`.
- `refreshSketch` and `refreshFeedback` remember `state.style` before their `await` and return if it has changed after. `setMode` does the same for the style and also returns if `state.mode !== mode`.
- `theme.css`, with the vellum tokens: `--vellum-solid: color-mix(in srgb, var(--mat) 14%, light-dark(#fafbfb, #2e3237));` with the comment "vellum where nothing may show through".
- `styles.css`, in the `max-width: 799px` block: `.send` uses `background: var(--vellum-solid)` and loses both `backdrop-filter` lines.

- [ ] **Step 4: Run the tests and look at the phone layout**

Run: `npm run typecheck && npx vitest run tests/page.test.ts`
Expected: all pass.

Then open the page at 390 × 844 with at least three notes and scroll the notes under the footer, in light and in dark.
Expected: no note text shows through the footer.

- [ ] **Step 5: Commit**

`git commit -m "Send hides in a round, a late drawing is dropped, a huge image is refused, and the phone footer is solid"`

---

### Task 12: Housekeeping

**Files:**
- Modify: `README.md`, `.gitignore`, `docs/2026-11-14-followups.md`

- [ ] **Step 1: README says what `review` does**

`calque review` prints the address and opens nothing. Change "This opens the review page at http://localhost:4800" to "This serves the review page at http://localhost:4800; open it in a browser".

- [ ] **Step 2: Notes made while trying the examples stay out of git**

Add to `.gitignore`:

```
examples/*/feedback.json
examples/*/feedback/
```

Run: `git status --short`
Expected: no `examples/` lines. The files stay on disk.

- [ ] **Step 3: Mark the follow-ups doc as history**

Under its title add: `> The look described here has since been replaced. `CLAUDE.md` describes the current one.`

- [ ] **Step 4: Commit**

`git commit -m "README says what review does; example notes stay out of git"`

---

### Task 13: Compare on the page: as sent, and now

**Files:**
- Modify: `src/page/app.js` (`thumbEl`, `noteEl`, `noteKey`, `loadStyle`, `setMode`; new `roundSheet`, `compareEl`), `src/page/styles.css`, `README.md`
- Test: `tests/page.test.ts`

A note that has a reply from the agent, shown in "Now", gets two keys under its close-up: **As sent** and **Now**. "As sent" shows the same spot on the snapshot of the last round the note went out in.

**Interfaces:**
- Produces in `app.js`: `const showSent: Set<string>` (ids of notes showing "as sent"); `roundSheet(round: number): Promise<{ url: string, viewBox: [number, number, number, number] } | null>`, cached per round in a `Map` and emptied, with its object URLs revoked, in `loadStyle`.

- [ ] **Step 1: Write the failing tests**

"a replied note can be compared with the drawing as it was sent":

```ts
await open("tee");
const at = await onFront(0.5, 0.5);
await page.mouse.click(at.x, at.y);
await page.keyboard.type("hem too long");
await page.click("#send");
await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
expect(await page.locator(".compare").count()).toBe(0);
updateFeedback(join(root, "tee"), (f) => reply(f, "n1", { text: "Shortened." }, new Date().toISOString()));
await expect.poll(() => page.locator(".compare").count()).toBe(1);
expect(await page.locator('.compare [aria-pressed="true"]').textContent()).toBe("Now");
await page.click(".compare >> text=As sent");
await expect.poll(() => page.locator(".note-thumb image").count()).toBe(1);
expect(await page.locator(".note-thumb image").getAttribute("href")).toMatch(/^blob:/);
expect(await page.locator(".note-thumb use").count()).toBe(0);
await page.click(".compare >> text=Now");
await expect.poll(() => page.locator(".note-thumb use").count()).toBe(1);
expect(await page.locator(".note-thumb image").count()).toBe(0);
```

"comparing says so when the round's drawing is gone": the same up to the reply; then `rmSync(join(root, "tee", "feedback", "round-1.svg"))`; click **As sent**; `#status` reads `Round 1's drawing is missing, so there is nothing to compare.` and **Now** is pressed again.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/page.test.ts -t "compar"`
Expected: FAIL, `.compare` never appears.

- [ ] **Step 3: Implement**

- A note can be compared when `state.mode === "now"`, `n.rounds.length > 0` and its thread has an entry by `claude`. Its round is the last of `n.rounds`.
- `roundSheet(round)`: fetch `sketch.svg?round=<n>` through `api`; read the root's `viewBox` with `DOMParser`; resolve to an object URL of a `Blob` of that text (`image/svg+xml`) and the viewBox; `null` when either step fails. An SVG shown as an image runs nothing and keeps its ids to itself, so it can't collide with the drawing on the sheet.
- `thumbEl(n)`: when `showSent.has(n.id)`, the close-up's viewBox comes from `noteRect(n.target)` (where the note was when it was pinned) and holds `<image href=url x y width height>` over the snapshot's viewBox in place of the `<use>`; the dashed area and the dot are drawn from the recorded position. When `roundSheet` resolves to `null`: remove the id from `showSent`, show the status line the test pins, and `renderNotes()`.
- `compareEl(n)`: `<div class="well compare" role="group" aria-label="Drawing version for note N">` with two buttons, `aria-pressed` on the chosen one. Choosing changes `showSent` and calls `renderNotes()`. `noteEl` puts it right after the close-up.
- `noteKey` includes `showSent.has(n.id)`. `showSent` is cleared in `loadStyle` and `setMode`.
- `styles.css`: `.compare { width: fit-content; margin: 0 0 6px; }`, and the rule for `.well.rounds > button` also covers `.well.compare > button`.

`README.md`: "When a reply arrives, **As sent** and **Now** under the note's close-up switch between the drawing as you sent it and as it is."

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npx vitest run tests/page.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "A replied note shows its spot as sent and as it is now"`

---

### Task 14: Compare in the report

**Files:**
- Modify: `src/report.ts` (`ReportInput`, `renderReport`, `closeUp`, `buildReport`, `REPORT_CSS`)
- Test: `tests/report.test.ts`

In a report of the current drawing, a note with a reply shows two close-ups: the round's snapshot, then now. A round's own report is unchanged.

**Interfaces:**
- Changes: `ReportInput` gains `snapshot?: (round: number) => string | null`, the round's sheet as SVG text, or `null` when it can't be had.
- Changes: `closeUp(n: Note, p: Placed, u: number, from?: { href: string; label: string }): string`. Without `from` it is today's close-up of `#rp-sheet`.

- [ ] **Step 1: Write the failing tests**

```ts
it("shows a replied note as sent and now, embedding each round's drawing once", () => {
  const two: FeedbackFile = {
    ...feedback,
    notes: [feedback.notes[0], { ...feedback.notes[0], id: "n4", text: "and here" }, feedback.notes[1]],
  };
  const html = render({ feedback: two, snapshot: (r) => (r === 1 ? SKETCH : null) });
  expect(html.match(/data:image\/svg\+xml;base64,/g)).toHaveLength(1);
  expect(html).toContain('<image id="rp-round-1" x="0" y="0" width="420" height="297"');
  expect(html.match(/<use href="#rp-round-1"\/>/g)).toHaveLength(2);
  expect(html.match(/As sent, round 1/g)).toHaveLength(2);
  expect(html).toContain('aria-label="Close-up of note 1 as sent in round 1"');
  // the draft has no reply: one close-up, no label
  expect(html.split('id="note-2"')[1]).not.toContain("As sent");
});

it("shows only now when the round's drawing can't be had, and in a round's own report", () => {
  expect(render({ snapshot: () => null })).not.toContain("As sent");
  expect(render()).not.toContain("As sent");
  expect(render({ round: 1, snapshot: () => SKETCH })).not.toContain("As sent");
});
```

In "buildReport and the report command", add to "uses the round's snapshot…": the report of the current drawing for that fixture contains `As sent, round 1` when its note has a reply. Read the fixture at `tests/report.test.ts:149-170` and add a reply to its note with `updateFeedback` if it has none.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/report.test.ts`
Expected: the new tests fail (`snapshot` is not a known property; no "As sent").

- [ ] **Step 3: Implement**

- `renderReport`, only when `round === undefined`: for each note with a reply by `claude` and a non-empty `rounds`, take its last round and ask `input.snapshot` once per round. For each round that gave a sheet, emit one `<image id="rp-round-<n>" x y width height href="data:image/svg+xml;base64,…">` (the snapshot's own viewBox) inside a single `<svg class="rp-defs" width="0" height="0" aria-hidden="true"><defs>…</defs></svg>` placed before the notes.
- That note's figure holds `<p class="rp-when">As sent, round N</p>`, a crop from `#rp-round-N`, `<p class="rp-when">Now</p>`, then the crop it has today. The as-sent crop is placed through `viewMatrices(snapshot)`, falling back to the recorded sheet position, exactly as the current drawing is placed.
- `buildReport` passes `snapshot: (r) => …` built from `snapshotOf` and `sheetSvg`, returning `null` when the snapshot is missing or throws a `DrawingError`.
- `REPORT_CSS`: `.rp-defs{position:absolute}`, `.rp-when{margin:0 0 4px;color:var(--ink-soft);font-size:var(--t-small)}`, `.rp-crop + .rp-when{margin-top:12px}`.

The policy from Task 2 already allows a `data:` image.

- [ ] **Step 4: Run the tests and look at one report**

Run: `npm run typecheck && npm test`
Expected: all pass.

Run: `npm run report -- --dir examples hoodie-001 --out /tmp/hoodie.html`, open it, and print it to PDF from the browser.
Expected: notes 1 and 2 each show "As sent, round 1" above "Now", on screen and in the PDF.

- [ ] **Step 5: Commit**

`git commit -m "The report shows a replied note as sent and as it is now"`

---

### Task 15: Say "design" and "drawing" in the code too

**Files:**
- Modify: every file under `src/` and `tests/`, and `README.md` where it names a route or a function

A rename only: no behaviour changes, so the existing tests are the test.

- [ ] **Step 1: Rename**

| Today | Becomes |
|---|---|
| `/api/styles/…` | `/api/designs/…` |
| `…/sketch.svg` (the route) | `…/drawing.svg` |
| stamp `{ sketch, feedback }` | `{ drawing, feedback }` |
| `listStyles`, `resolveStyle` | `listDesigns`, `resolveDesign` |
| `stylesDir`, `styleDir`, `opts.stylesDir` | `designsDir`, `designDir`, `opts.designsDir` |
| `snapshotSketch` | `snapshotDrawing` |
| `ReportInput.style`, `ReportInput.sketchSvg` | `design`, `drawingSvg` |
| page: `state.style`, `state.styles`, `stylePath`, `loadStyle`, `loadStyles`, `showSketch`, `refreshSketch` | `state.design`, `state.designs`, `designPath`, `loadDesign`, `loadDesigns`, `showDrawing`, `refreshDrawing` |
| page ids `stylePick`, `styleName` | `designPick`, `designName` |
| `localStorage` key `calque-style` | `calque-design` |
| words people read: "No such style.", "Current sketch", "Sketch of …", "The sketch is not an SVG.", "The sketch has no viewBox.", "Show pin N on the sketch", `<style>` in the report command's usage | the same with "design" and "drawing" |

Not renamed: the `sketchSnapshot` field in `feedback.json`, `sketch.*` as the first file name `findDrawing` looks for, the default folder `./styles`, and anything that is CSS or the DOM's `style`.

- [ ] **Step 2: Verify**

Run: `npm run typecheck && npm test`
Expected: all pass.

Run: `grep -rnE "sketch|Sketch" src tests | grep -vE "sketchSnapshot|\"sketch\"|sketch\.(svg|png|pdf|\*)"`
Expected: no lines but fixture file names and the `findDrawing` comment.

Run: `grep -rnE "\b(styles?Dir|listStyles|resolveStyle|stylePick|styleName|api/styles)\b" src tests README.md CLAUDE.md`
Expected: no lines.

- [ ] **Step 3: Commit**

`git commit -m "The code says design and drawing, as the page does"`
