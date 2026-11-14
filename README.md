<img src="assets/logo.svg" height="64" alt="calque">

# calque

calque lets you mark up a drawing and turns your marks into a report.

You click a spot on a drawing, or drag over an area, and write a note. Each note records what you pointed at and where. The notes become a printable report: the sheet with numbered marks, a close-up of each spot, your words, any reference images, and the replies. An agent such as Claude can read the same notes, fix the drawing and answer each one.

A calque is the sheet of tracing paper laid over a drawing to mark it up.

## Usage

Requires Node 20+.

```bash
npm install
npm run review -- --dir examples
```

This opens the review page at http://localhost:4800 (set `PORT` to change it).

- Click the drawing to pin a note, or drag to mark an area.
- Paste or drop an image into a note to attach a reference.
- Press **Send** to hand the notes over as a round. **Round 1**, **Round 2** and so on show the drawing as it was when you sent them.
- **Open report** shows the report for what is on screen. Print it from the browser to get a PDF.

## The folder of designs

calque works on a folder with one subfolder per design, each holding a `sketch.svg`. The folder is `--dir <folder>`, or `CALQUE_DIR`, or `./styles`.

Notes live next to the drawing in `<design>/feedback.json`. Snapshots and images live in `<design>/feedback/`.

Today the drawing must be an SVG with its views in `<g id="front">` and `<g id="back">`, as [toile](https://github.com/fzizzle/toile) draws them. Any image or PDF is planned.

## Commands

| Command | What it does |
|---|---|
| `calque review` | opens the review page |
| `calque report` | writes a report per design to `out/calque/` |
| `calque report <design> --round 2 --out file.html` | one design, one round, as it was sent |
| `calque feedback` | lists the notes waiting for a reply |
| `calque feedback reply <design> <id> "<text>" --commit <sha>` | answers a note |
| `calque feedback wontfix <design> <id> "<reason>"` | declines a note |

In this repo, run them as `npm run review`, `npm run report` and `npm run feedback`, with arguments after `--`.

## Code

| Path | Contents |
|---|---|
| `src/feedback.ts` | the note model and its steps (draft, sent, answered, done) |
| `src/store.ts` | reading and writing `feedback.json`, snapshots, images |
| `src/server.ts` | the local server behind the page |
| `src/page` | the review page (plain JS, no build step) |
| `src/report.ts` | the report |
| `src/cli` | the commands |

```bash
npm test
npm run typecheck
```

`docs/` holds the original design, plan and follow-ups, written when calque was toile's review page.
