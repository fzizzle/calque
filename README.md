<img src="assets/logo.svg" height="64" alt="calque">

# calque

calque lets you mark up a drawing and turns your marks into a report.

You click a spot on a drawing, or drag over an area, and write a note. Each note records what you pointed at and where. The notes become a printable report: the sheet with numbered marks, a close-up of each spot, your words, any reference images, and the replies. An agent such as Claude can read the same notes, fix the drawing and answer each one.

A calque is the sheet of tracing paper laid over a drawing to mark it up.

## Usage

Requires Node 20+.

In this repo:

```bash
npm install
npm run review -- --dir examples
```

In another project, install it from GitHub and run it there:

```bash
npm install --save-dev github:fzizzle/calque
npx --no-install calque review --dir designs
```

This serves the review page at http://localhost:4800; open it in a browser (`--port` or `PORT` changes it).

- Click the drawing to pin a note, or drag to mark an area.
- Scroll over the drawing to zoom. To move around, use the Pan tool, hold Space and drag, or drag with the middle button.
- Click a note's bubble and press Delete to remove it. Undo and Redo (Ctrl+Z, Ctrl+Shift+Z) cover pinning, moving and deleting.
- **Move** on a draft note lets you click or drag again to place it somewhere else.
- Paste or drop an image into a note to attach a reference. Remove one with the × on its thumbnail.
- Enter finishes a note; Shift+Enter starts a new line.
- Press **Send** (or Ctrl+Enter) to hand the notes over as a round. **Round 1**, **Round 2** and so on show the drawing as it was when you sent them, with the notes that went out in that round.
- When a reply arrives, **As sent** and **Now** under the note's close-up switch between the drawing as you sent it and as it is.
- **Open report** shows the report for what is on screen, in the page's colours. Print it from the browser to get a PDF.
- Click **calque** at the top left (or press Ctrl+,) for settings: light, dark or match the system, the colour, and the text size. They are kept in the browser.

The page updates by itself the moment the drawing or a reply changes on disk.

## The folder of designs

calque works on a folder with one subfolder per design, each holding a drawing. The folder is `--dir <folder>`, or `CALQUE_DIR`, or `./styles`.

The drawing can be an SVG, a PNG, JPEG or WebP image, or a PDF (its first page). When a folder holds several, calque takes `sketch.*`, then `drawing.*`, then the first by name. A PDF needs `pdftocairo`, which comes with poppler.

Notes live next to the drawing in `<design>/feedback.json`. Snapshots and images live in `<design>/feedback/`.

A note records where it is in the drawing's own units. An SVG drawn by [toile](https://github.com/fzizzle/toile), with its views in `<g id="front">` and `<g id="back">`, gets more: each note also records the view, the part under the pin and the position in garment mm, so it stays on the garment when the sheet is redrawn at another scale.

## Commands

| Command | What it does |
|---|---|
| `calque review` | serves the review page |
| `calque report` | writes a report per design to `out/calque/` |
| `calque report <design> --round 2 --out file.html` | one design, one round, as it was sent |
| `calque report --colour green` | the colour: `lilac-green` (default), `lilac`, `green` or `none` |
| `calque export <design> --out folder` | the sent notes as one folder for someone without calque |
| `calque mcp` | serves the notes to an agent over MCP |
| `calque feedback` | lists the notes waiting for a reply |
| `calque feedback wait` | waits until notes are sent, then lists them |
| `calque feedback reply <design> <id> "<text>" --commit <sha>` | answers a note |
| `calque feedback wontfix <design> <id> "<reason>"` | declines a note |

In this repo, run them as `npm run review`, `npm run report`, `npm run export` and `npm run feedback`, with arguments after `--`.

There are two ways to hand the notes to an agent: the `calque feedback` commands, or `calque mcp` for an agent that speaks MCP (below). An agent that keeps `calque feedback wait` running in the background, or calls `wait_for_notes` again and again, is woken when you press Send. Any other agent needs telling: say "check feedback" after you send.

## Handing notes to someone without calque

`calque export` writes one folder per design that has sent notes, to `out/calque/<design>-notes`. Use `--round <n>` to keep to one round.

`--out <folder>` chooses where. With a design named, it is the export folder itself. With none, it is the folder the `<design>-notes` folders go in. It can't be in the designs folder.

A folder calque exported before is replaced. Any other folder that isn't empty is left alone.

```
<design>-notes/
  report.html        the report, for anyone with a browser
  annotations.json   the notes and replies as W3C Web Annotations
  sketch.svg         the drawing now, with scripts removed
  round-1.svg        the drawing as each round was sent
  images/            the images attached to the notes
```

## From an agent

Any agent that speaks MCP can work the notes. `calque mcp` serves four tools over stdio: `list_notes`, `wait_for_notes`, `reply` and `decline`. Notes come with their images, and replies show as from the agent.

Install calque in the project first:

```bash
npm install --save-dev github:fzizzle/calque
```

Then start it with `npx --no-install calque`. The `calque` package on npm is a different one, and without `--no-install` npx would fetch it.

Claude Code, in the project:

```bash
claude mcp add calque -- npx --no-install calque mcp --dir designs
```

Cursor, in the project's `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "calque": { "command": "npx", "args": ["--no-install", "calque", "mcp", "--dir", "designs"] }
  }
}
```

Codex and Windsurf keep one config for every project, so give the full path to the project's calque and to its designs.

Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.calque]
command = "/path/to/project/node_modules/.bin/calque"
args = ["mcp", "--dir", "/path/to/project/designs"]
```

Windsurf, in `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "calque": { "command": "/path/to/project/node_modules/.bin/calque", "args": ["mcp", "--dir", "/path/to/project/designs"] }
  }
}
```

Paths are relative to where the agent starts the server, so use an absolute path for `--dir` if in doubt.

## Code

| Path | Contents |
|---|---|
| `src/feedback.ts` | the note model and its steps (draft, sent, answered, done) |
| `src/drawing.ts` | finding a design's drawing and turning it into one SVG sheet |
| `src/store.ts` | reading and writing `feedback.json`, snapshots, images |
| `src/server.ts` | the local server behind the page |
| `src/page` | the review page (plain JS, no build step); `theme.css` holds the look the report shares, `fonts` the bundled Archivo (OFL) |
| `src/report.ts` | the report |
| `src/export.ts` | the export folder and its W3C annotations |
| `src/agent.ts` | the agent's side of the notes: list, wait, answer; the CLI and the MCP server share it |
| `src/mcp.ts` | the MCP server |
| `src/version.ts` | calque's version, from `package.json` |
| `src/cli` | the commands |

```bash
npm test
npm run typecheck
```

`tests/page.test.ts` drives the page in a real browser. It uses a Chromium or Chrome already on the machine (or the one `CALQUE_BROWSER` points at) and is skipped when there is none.

`docs/` holds the original design, plan and follow-ups, written when calque was toile's review page.
