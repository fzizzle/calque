import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { sheetSvg } from "./drawing";
import { isBlank, notesInRound, type FeedbackFile, type Note, type Status } from "./feedback";
import { locationLabel, multiply, partLabel, placedRect, placeTarget } from "./page/geometry.js";
import { drawingOf, feedbackFilePath, isAreaShot, readFeedback, snapshotOf } from "./store";

/**
 * The review report: one self-contained HTML page for a design, laid out from the notes pinned on
 * its drawing. It holds the sheet with numbered marks, an index, and one entry per note with a
 * close-up, the note, its reference images and the conversation. It prints to PDF from a browser.
 */

export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
type Rect = [number, number, number, number];
type Placed = { tip?: { x: number; y: number }; rect?: Rect };

/** How the report looks, from the page's settings. Anything left out is the default. */
export type Look = { theme?: "light" | "dark"; tint?: Tint; size?: "large" };
export const TINTS = ["lilac-green", "lilac", "green", "none"] as const;
export type Tint = (typeof TINTS)[number];

/** A Look from query parameters (`theme`, `colour`, `size`), ignoring anything it doesn't know. */
export function readLook(q: URLSearchParams): Look {
  const look: Look = {};
  const theme = q.get("theme");
  if (theme === "light" || theme === "dark") look.theme = theme;
  const tint = q.get("colour");
  if ((TINTS as readonly string[]).includes(tint ?? "")) look.tint = tint as Tint;
  if (q.get("size") === "large") look.size = "large";
  return look;
}

const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export class ReportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportError";
  }
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (v: number): string => String(Math.round(v * 100) / 100);

/** An SVG `transform` attribute as a matrix. Null when it uses something other than translate, scale or matrix. */
function parseTransform(value: string): Matrix | null {
  let m = IDENTITY;
  let rest = value.trim();
  while (rest) {
    const hit = /^(\w+)\s*\(([^)]*)\)[\s,]*/.exec(rest);
    if (!hit) return null;
    const v = hit[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (v.some(Number.isNaN)) return null;
    let step: Matrix;
    if (hit[1] === "translate" && v.length >= 1) step = { ...IDENTITY, e: v[0], f: v[1] ?? 0 };
    else if (hit[1] === "scale" && v.length >= 1) step = { ...IDENTITY, a: v[0], d: v[1] ?? v[0] };
    else if (hit[1] === "matrix" && v.length === 6) step = { a: v[0], b: v[1], c: v[2], d: v[3], e: v[4], f: v[5] };
    else return null;
    m = multiply(m, step);
    rest = rest.slice(hit[0].length);
  }
  return m;
}

/**
 * Garment mm → sheet mm for each view group (`<g id="front">`, `<g id="back">`) in a drawing, read
 * from the transforms of the groups around it. A view is left out when it isn't in the drawing or
 * its transforms can't be read; its notes then fall back to the sheet position they recorded.
 */
export function viewMatrices(svg: string): Partial<Record<"front" | "back", Matrix>> {
  const out: Partial<Record<"front" | "back", Matrix>> = {};
  const stack: (Matrix | null)[] = [];
  for (const tag of svg.matchAll(/<(\/?)g\b([^>]*)>/g)) {
    if (tag[1]) {
      stack.pop();
      continue;
    }
    const attrs = tag[2];
    const parent = stack.length ? stack[stack.length - 1] : IDENTITY;
    const t = /\btransform="([^"]*)"/.exec(attrs);
    const own = t ? parseTransform(t[1]) : IDENTITY;
    const m = parent && own ? multiply(parent, own) : null;
    const id = /\bid="(front|back)"/.exec(attrs);
    if (id && m) out[id[1] as "front" | "back"] = m;
    if (!attrs.trimEnd().endsWith("/")) stack.push(m);
  }
  return out;
}

/** The sheet's viewBox and everything inside its root element. */
function splitSvg(svg: string): { viewBox: Rect; inner: string } {
  const open = /<svg\b[^>]*>/.exec(svg);
  const close = svg.lastIndexOf("</svg>");
  if (!open || close < 0) throw new ReportError("The drawing is not an SVG.");
  const vb = /\bviewBox="([^"]*)"/.exec(open[0])?.[1].split(/[\s,]+/).map(Number);
  if (!vb || vb.length !== 4 || vb.some(Number.isNaN)) throw new ReportError("The drawing has no viewBox.");
  return { viewBox: vb as Rect, inner: svg.slice(open.index + open[0].length, close) };
}

const STATUS_WORD: Record<Status, string> = {
  draft: "Not sent",
  sent: "Waiting for a reply",
  answered: "Answered",
  done: "Done",
  wontfix: "Declined",
};

const noteNo = (n: Note): string => n.id.slice(1);
/** A note worth reporting: it says something, shows something, or has a conversation. */
const hasContent = (n: Note): boolean => !isBlank(n);


/**
 * Marks for one note, in sheet units, as the page draws them: its area, a dot on the clicked
 * spot, and a numbered badge on the area's top-right corner. `r` is the badge's radius and `u` is a
 * sheet unit that is 1 on an A3 sheet in mm, so line widths keep their look on a sheet of any size.
 */
function marks(n: Note, p: Placed, r: number, u: number): string {
  const cls = `rp-mark rp-${n.status}`;
  const [x1, y1, x2, y2] = placedRect(n.target, p);
  const settled = n.status === "done" || n.status === "wontfix";
  let out = `<rect class="${cls} rp-box" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}" ${settled ? dash(u) : `stroke-width="${num(0.45 * u)}"`}/>`;
  if (p.tip) out += `<circle class="${cls} rp-dot" cx="${num(p.tip.x)}" cy="${num(p.tip.y)}" r="${num(0.9 * u)}" stroke-width="${num(0.35 * u)}"/>`;
  out += `<circle class="${cls} rp-pin" cx="${num(x2)}" cy="${num(y1)}" r="${num(r)}" stroke-width="${num(0.35 * u)}"/>`;
  out += `<text class="rp-pin-no rp-${n.status}" x="${num(x2)}" y="${num(y1)}" font-size="${num(r * 0.87)}" dy="0.35em">${noteNo(n)}</text>`;
  return out;
}

const dash = (u: number): string => `stroke-width="${num(0.45 * u)}" stroke-dasharray="${num(1.6 * u)} ${num(1.1 * u)}"`;

/** A close-up of the note's area. `from` crops an embedded round's drawing instead of the current sheet. */
function closeUp(n: Note, p: Placed, u: number, from?: { href: string; label: string }): string {
  const [x1, y1, x2, y2] = placedRect(n.target, p);
  const w = Math.max(8, (x2 - x1) * 1.3);
  const h = Math.max(8, (y2 - y1) * 1.3);
  const box = `${num((x1 + x2) / 2 - w / 2)} ${num((y1 + y2) / 2 - h / 2)} ${num(w)} ${num(h)}`;
  const spot = p.tip ? `<circle class="rp-spot" cx="${num(p.tip.x)}" cy="${num(p.tip.y)}" r="${num(h * 0.03)}" stroke-width="${num(0.35 * u)}"/>` : "";
  const area = `<rect class="rp-mark rp-box rp-${n.status}" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}" ${dash(u)}/>`;
  return `<svg class="rp-close" viewBox="${box}" role="img" aria-label="Close-up of note ${noteNo(n)}${from ? ` ${from.label}` : ""}"><use href="${from?.href ?? "#rp-sheet"}"/>${area}${spot}</svg>`;
}

const day = (iso: string): string => iso.slice(0, 10);

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

export type ReportInput = {
  design: string;
  feedback: FeedbackFile;
  /** The sheet the marks are drawn on: the current drawing, or a round's snapshot. */
  drawingSvg: string;
  /** Only this round's notes, placed where they were recorded on that round's snapshot. */
  round?: number;
  /** A note image as a data URI, or null when it can't be read. */
  image: (path: string) => string | null;
  now: string;
  /** Where the review page is, for a link back to the drawing. Left out of a report written to a file. */
  backHref?: string;
  look?: Look;
  /** A round's sheet as SVG text, or null when it can't be had. Used only in a report of the current drawing. */
  snapshot?: (round: number) => string | null;
};

export type Views = Partial<Record<"front" | "back", Matrix>>;

/** Where a note sits on a sheet whose views are `views`: through its view's transform, or as recorded. */
export function placeNote(n: Note, views: Views): Placed {
  const m = n.target.view === "sheet" ? IDENTITY : (views[n.target.view] ?? null);
  return placeTarget(n.target, m, m ? IDENTITY : null);
}

export function renderReport(input: ReportInput): string {
  const { design, feedback, round } = input;
  const { viewBox, inner } = splitSvg(input.drawingSvg);
  const views = round === undefined ? viewMatrices(input.drawingSvg) : {};
  const inRound = round === undefined ? feedback.notes : notesInRound(feedback, round);
  const notes = inRound.filter(hasContent);
  const blank = inRound.length - notes.length;
  // A note on the whole sheet is already in sheet units. One on a view is placed through that view's
  // transform, so it stays on the garment after a redraw; on a round's snapshot it is where it was made.
  const placed = new Map(notes.map((n) => [n.id, placeNote(n, views)]));

  // A note with a reply also shows the drawing as it was when last sent. Each round's drawing goes in
  // once, as an image (a second inline copy would repeat the first one's ids), and the close-ups crop it.
  const sentRound = (n: Note): number | undefined =>
    round === undefined && input.snapshot && n.thread.some((e) => e.by === "claude") ? n.rounds[n.rounds.length - 1] : undefined;
  const snapshots = new Map<number, { svg: string; viewBox: Rect; views: Partial<Record<"front" | "back", Matrix>> }>();
  for (const n of notes) {
    const r = sentRound(n);
    if (r === undefined || snapshots.has(r)) continue;
    const svg = input.snapshot!(r);
    if (!svg) continue;
    try {
      snapshots.set(r, { svg, viewBox: splitSvg(svg).viewBox, views: viewMatrices(svg) });
    } catch {
      // A drawing that can't be read is left out: the note shows only how it is now.
    }
  }
  const defs = snapshots.size
    ? `<svg class="rp-defs" width="0" height="0" aria-hidden="true"><defs>${[...snapshots]
        .map(([r, { svg, viewBox: [x, y, w, h] }]) => `<image id="rp-round-${r}" x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" href="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"/>`)
        .join("")}</defs></svg>`
    : "";
  const crops = (n: Note): string => {
    const now = `<div class="rp-crop">${closeUp(n, placed.get(n.id)!, unit)}</div>`;
    const r = sentRound(n);
    const snap = r === undefined ? undefined : snapshots.get(r);
    if (r === undefined || !snap) return now;
    const then = closeUp(n, placeNote(n, snap.views), unit, { href: `#rp-round-${r}`, label: `as sent in round ${r}` });
    return `<p class="rp-when">As sent, round ${r}</p><div class="rp-crop">${then}</div><p class="rp-when">Now</p>${now}`;
  };
  const pinR = viewBox[2] * 0.011;
  const unit = viewBox[2] / 420;

  // The title block, like the one on a drawing: what was reported, when, and how the notes stand.
  const sentAt = round === undefined ? undefined : feedback.rounds.find((r) => r.n === round)?.sentAt;
  const cells: [string, string][] = [
    ["Drawing", round === undefined ? "Current drawing" : `Round ${round}${sentAt ? `, sent ${day(sentAt)}` : ""}`],
    ["Made", day(input.now)],
    ["Notes", String(notes.length)],
    ...(Object.keys(STATUS_WORD) as Status[])
      .map((st): [string, string] => [STATUS_WORD[st], String(notes.filter((n) => n.status === st).length)])
      .filter(([, c]) => c !== "0"),
  ];
  if (blank) cells.push(["Left out", `${blank} blank ${blank === 1 ? "note" : "notes"}`]);
  const spare = (3 - (cells.length % 3)) % 3; // the last cell takes up the rest of its row
  const block = cells
    .map(([label, value], i) => {
      const span = i === cells.length - 1 && spare ? ` style="grid-column:span ${spare + 1}"` : "";
      return `<div${span}><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
    })
    .join("");

  const index = notes
    .map(
      (n) =>
        `<tr><td><a href="#note-${noteNo(n)}">${noteNo(n)}</a></td><td>${esc(partLabel(n.target))}</td>` +
        `<td>${esc(firstLine(n))}</td><td><span class="rp-status rp-${n.status}">${STATUS_WORD[n.status]}</span></td></tr>`,
    )
    .join("");

  const entries = notes
    .map((n) => {
      const images = n.images
        .filter((path) => !isAreaShot(path))
        .map((path) => {
          const src = input.image(path);
          return src ? `<img class="rp-ref" src="${src}" alt="Reference image for note ${noteNo(n)}"/>` : `<p class="rp-missing">Missing image: ${esc(path)}</p>`;
        })
        .join("");
      const thread = n.thread
        .map(
          (e) =>
            `<li class="rp-from-${e.by === "claude" ? "agent" : "you"}"><p class="rp-by"><span>${e.by === "claude" ? "Agent" : "You"}, ${day(e.at)}</span>` +
            `${e.commit ? `<span class="rp-commit">commit ${esc(e.commit.slice(0, 7))}</span>` : ""}</p><p>${esc(e.text)}</p></li>`,
        )
        .join("");
      return (
        `<article class="rp-note rp-${n.status}" id="note-${noteNo(n)}"><p class="rp-no" aria-hidden="true">${noteNo(n)}</p>` +
        `<figure class="rp-fig">${crops(n)}<figcaption>${esc(locationLabel(n.target))}</figcaption></figure>` +
        `<div class="rp-body"><h2><span class="sr">Note ${noteNo(n)}: </span>${esc(partLabel(n.target))}</h2>` +
        `<p class="rp-meta"><span class="rp-status rp-${n.status}">${STATUS_WORD[n.status]}</span>` +
        `${n.rounds.length && round === undefined ? `<span>${n.rounds.length === 1 ? "Round" : "Rounds"} ${n.rounds.join(", ")}</span>` : ""}</p>` +
        (n.text.trim() ? `<p class="rp-text">${esc(n.text.trim())}</p>` : "") +
        (images ? `<div class="rp-refs">${images}</div>` : "") +
        (thread ? `<ol class="rp-thread">${thread}</ol>` : "") +
        `</div></article>`
      );
    })
    .join("");

  const sheet =
    `<svg class="rp-sheet" viewBox="${viewBox.join(" ")}" role="img" aria-label="Drawing of ${esc(design)} with numbered notes">` +
    `<g id="rp-sheet">${inner}</g>${notes.map((n) => marks(n, placed.get(n.id)!, pinR, unit)).join("")}</svg>`;

  const look = input.look ?? {};
  const attrs = [
    look.theme ? ` data-theme="${look.theme}"` : "",
    look.tint ? ` data-tint="${look.tint}"` : "",
    look.size ? ` data-size="${look.size}"` : "",
  ].join("");

  return `<!doctype html>
<html lang="en"${attrs}>
<head>
<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}"/>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(design)} review report</title>
<style>${reportCss()}</style>
</head>
<body class="mat-surface">
<nav class="rp-bar vellum"><span class="rp-brand">${LOGO}<span class="head-style">calque</span></span>${
    input.backHref ? `<a class="btn btn-icon" href="${esc(input.backHref)}" title="Back to the drawing" aria-label="Back to the drawing">${ICON_BACK}</a>` : ""
  }<button class="btn btn-icon" type="button" id="rp-print" title="Print or save as PDF" aria-label="Print or save as PDF">${ICON_PRINT}</button></nav>
<article class="rp-page">
<header class="rp-head"><div><h1>${esc(design)}</h1><p class="rp-kind">Review report</p></div><div class="rp-block">${block}</div></header>
<section class="rp-overview">${sheet}</section>
${notes.length ? `<table class="rp-index"><thead><tr><th>No.</th><th>Where</th><th>Note</th><th>Status</th></tr></thead><tbody>${index}</tbody></table>` : `<p class="rp-empty">No notes to report.</p>`}
${defs}
<section class="rp-notes">${entries}</section>
</article>
<script>${PRINT_SCRIPT}</script>
</body>
</html>
`;
}

function firstLine(n: Note): string {
  const text = n.text.trim() || n.thread[n.thread.length - 1]?.text.trim() || "(image only)";
  const line = text.split("\n")[0];
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
}

/** Build a design's report from disk. `round` reports that round on its own snapshot. */
export function buildReport(designDir: string, design: string, opts: { round?: number; now: string; backHref?: string; look?: Look; only?: (n: Note) => boolean }): string {
  const feedback = readFeedback(designDir);
  const drawing = opts.round === undefined ? drawingOf(designDir) : snapshotOf(designDir, feedback, opts.round);
  if (!drawing) throw new ReportError(`No round ${opts.round} for ${design}.`);
  const image = (rel: string): string | null => {
    const path = feedbackFilePath(designDir, rel);
    const type = path && MIME[extname(path).toLowerCase()];
    return path && type ? `data:${type};base64,${readFileSync(path).toString("base64")}` : null;
  };
  const snapshot = (r: number): string | null => {
    try {
      const d = snapshotOf(designDir, feedback, r);
      return d ? sheetSvg(d) : null;
    } catch {
      return null; // a snapshot that is gone or unreadable only costs the "as sent" close-up
    }
  };
  const shown = opts.only ? { ...feedback, notes: feedback.notes.filter(opts.only) } : feedback;
  return renderReport({ design, feedback: shown, drawingSvg: sheetSvg(drawing), round: opts.round, image, snapshot, now: opts.now, backHref: opts.backHref, look: opts.look });
}

const ICON_BACK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>`;
const ICON_PRINT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/></svg>`;
const LOGO = `<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#F3EEE4"/><rect x="11" y="10" width="30" height="38" rx="2.5" fill="none" stroke="#1C1C1C" stroke-width="2.4"/><rect x="23" y="17" width="30" height="38" rx="2.5" fill="#F3EEE4" fill-opacity="0.82" stroke="#1C1C1C" stroke-width="2.4"/><circle class="ring" cx="38" cy="36" r="9.5" fill="none" stroke-width="1.6" stroke-dasharray="2.5 2.2"/><circle class="dot" cx="38" cy="36" r="4.2"/></svg>`;

// The report shares the page's look (theme.css): the mat, a vellum bar, and the report itself as a
// sheet of paper. The paper is always light, whatever the theme. Archivo is embedded (Latin only),
// so the file stands alone. Every class is prefixed so the drawing's own class names can't collide.
const PRINT_SCRIPT = 'document.getElementById("rp-print").addEventListener("click",()=>print())';

/** The report may run only its own print script, by hash, so a drawing pasted into it can run nothing. */
export const REPORT_CSP = `default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'sha256-${createHash("sha256").update(PRINT_SCRIPT).digest("base64")}'; base-uri 'none'; form-action 'none'`;

const PAGE_DIR = fileURLToPath(new URL("./page/", import.meta.url));
let css: string | undefined;

function reportCss(): string {
  if (css !== undefined) return css;
  const font = readFileSync(`${PAGE_DIR}fonts/archivo-latin.woff2`).toString("base64");
  css =
    `@font-face{font-family:"Archivo";font-style:normal;font-weight:400 600;font-stretch:100% 112%;src:url(data:font/woff2;base64,${font}) format("woff2")}\n` +
    readFileSync(`${PAGE_DIR}theme.css`, "utf8") +
    REPORT_CSS;
  return css;
}

const REPORT_CSS = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:0 16px 72px;color:var(--ink);font:var(--t-ui)/1.45 var(--font)}
p{margin:0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.rp-bar{position:sticky;top:14px;z-index:2;display:flex;align-items:center;gap:8px;max-width:1040px;height:56px;margin:14px auto 0;padding:0 10px 0 14px}
.rp-brand{display:flex;align-items:center;gap:10px;margin-right:auto;font-size:var(--t-head)}
.rp-brand .brand-mark{width:28px;height:28px}
.rp-bar .btn-icon{width:36px;height:36px}

.rp-page{color-scheme:light;max-width:1000px;margin:26px auto 0;padding:56px 64px 64px;background:var(--paper);color:var(--ink);box-shadow:var(--shadow-paper),0 30px 60px -30px rgb(20 26 32/.25)}
.rp-head{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:32px;align-items:end;padding-bottom:28px;border-bottom:1.5px solid var(--ink)}
.rp-head h1{margin:0;font-size:var(--t-title);font-weight:600;font-stretch:var(--head-width);letter-spacing:-.03em;line-height:1;overflow-wrap:anywhere}
.rp-kind{margin-top:12px;font-size:var(--t-read);color:var(--ink-soft)}
.rp-block{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:#dfe2e4;border:1px solid var(--ink)}
.rp-block div{padding:7px 10px 8px;background:var(--paper)}
.rp-block span{display:block;font-size:var(--t-small);color:var(--ink-soft)}
.rp-block b{display:block;margin-top:1px;font-size:var(--t-read);font-weight:400;font-variant-numeric:tabular-nums}

.rp-overview{margin-top:32px;padding:18px;background:#f4f5f5}
.rp-sheet{display:block;width:100%;height:auto;background:#fff;box-shadow:0 0 0 1px rgb(20 26 32/.06),0 2px 8px -2px rgb(20 26 32/.12)}
.rp-mark{fill:none;stroke:var(--pin-open)}
.rp-mark.rp-answered{stroke:var(--pin-answered)}
.rp-mark.rp-done,.rp-mark.rp-wontfix{stroke:var(--pin-done)}
.rp-sheet .rp-box{fill:color-mix(in srgb,var(--pin-open) 13%,transparent)}
.rp-sheet .rp-box.rp-answered{fill:color-mix(in srgb,var(--pin-answered) 13%,transparent)}
.rp-sheet .rp-box.rp-done,.rp-sheet .rp-box.rp-wontfix{fill:color-mix(in srgb,var(--pin-done) 6%,transparent)}
.rp-pin,.rp-dot{fill:var(--pin-open);stroke:#fff}
.rp-pin.rp-answered,.rp-dot.rp-answered{fill:var(--pin-answered)}
.rp-pin.rp-done,.rp-pin.rp-wontfix,.rp-dot.rp-done,.rp-dot.rp-wontfix{fill:var(--pin-done)}
.rp-pin-no{fill:#fff;font-weight:600;font-family:var(--font);text-anchor:middle}
.rp-pin.rp-draft{fill:#fff;stroke:var(--pin-open)}
.rp-pin-no.rp-draft{fill:var(--pin-open)}
.rp-spot{fill:none;stroke:var(--accent-paper)}

.rp-index{width:100%;margin-top:36px;border-collapse:collapse}
.rp-index th{padding:0 12px 8px 0;border-bottom:1.5px solid var(--ink);color:var(--ink-soft);font-size:var(--t-small);font-weight:400;text-align:left}
.rp-index td{padding:10px 12px 10px 0;border-bottom:1px solid #dfe2e4;vertical-align:baseline}
.rp-index td:first-child{width:48px}
.rp-index a{color:inherit;font-weight:600;font-variant-numeric:tabular-nums;text-decoration:none}
.rp-index a:hover{text-decoration:underline}
.rp-status{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;color:var(--ink-soft)}
.rp-status::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--pin-open)}
.rp-status.rp-answered{color:var(--accent-paper)}
.rp-status.rp-answered::before{background:var(--pin-answered)}
.rp-status.rp-done::before,.rp-status.rp-wontfix::before{background:var(--pin-done)}
.rp-empty{margin-top:32px;color:var(--ink-soft)}

.rp-notes{margin-top:28px;border-top:1.5px solid var(--ink)}
.rp-notes:empty{display:none}
.rp-note{--nc:var(--pin-open);display:grid;grid-template-columns:36px 260px minmax(0,1fr);gap:0 28px;padding:36px 0;border-top:1px solid #dfe2e4;break-inside:avoid}
.rp-note:first-child{border-top:0}
.rp-note.rp-answered{--nc:var(--pin-answered)}
.rp-note.rp-done,.rp-note.rp-wontfix{--nc:var(--pin-done)}
.rp-no{color:var(--nc);font-size:var(--t-head);font-weight:600;font-stretch:var(--head-width);letter-spacing:var(--head-track);line-height:1.1;font-variant-numeric:tabular-nums}
.rp-fig{margin:0}
.rp-defs{position:absolute}
.rp-when{margin:0 0 4px;color:var(--ink-soft);font-size:var(--t-small)}
.rp-crop + .rp-when{margin-top:12px}
/* registration ticks at the four corners: this is a crop of the sheet */
.rp-crop{--tick:linear-gradient(var(--ink),var(--ink));padding:7px;background:
var(--tick) left top/9px 1px no-repeat,var(--tick) left top/1px 9px no-repeat,
var(--tick) right top/9px 1px no-repeat,var(--tick) right top/1px 9px no-repeat,
var(--tick) left bottom/9px 1px no-repeat,var(--tick) left bottom/1px 9px no-repeat,
var(--tick) right bottom/9px 1px no-repeat,var(--tick) right bottom/1px 9px no-repeat}
.rp-close{display:block;width:100%;height:auto;background:#fff;box-shadow:0 0 0 1px rgb(20 26 32/.08),0 3px 10px -4px rgb(20 26 32/.18)}
.rp-fig figcaption{margin-top:10px;color:var(--ink-soft);font-size:var(--t-small);font-variant-numeric:tabular-nums}
.rp-body h2{margin:0;font-size:var(--t-head);font-weight:600;font-stretch:var(--head-width);letter-spacing:var(--head-track);line-height:1.2}
.rp-meta{display:flex;flex-wrap:wrap;gap:14px;margin-top:6px;color:var(--ink-soft);font-size:var(--t-small)}
.rp-text{max-width:60ch;margin-top:16px;font-size:var(--t-read);line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.rp-refs{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.rp-ref{display:block;max-width:260px;max-height:220px;box-shadow:var(--shadow-paper)}
.rp-thread{max-width:60ch;margin:20px 0 0;padding:0;list-style:none}
.rp-thread li{margin-top:8px;padding:12px 14px 13px;border-left:2px solid var(--rule-strong);background:#f6f7f7}
.rp-thread li.rp-from-agent{border-left-color:var(--accent-paper);background:color-mix(in srgb,var(--accent-paper) 6%,#f6f7f7)}
.rp-by{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:3px;color:var(--ink-soft);font-size:var(--t-small)}
.rp-commit{color:var(--accent-paper);font-variant-numeric:tabular-nums}
.rp-thread p:last-child{font-size:var(--t-read);line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}

@media (max-width:760px){
  :root{--t-title:40px}
  body{padding:0 8px 40px}
  .rp-bar{top:8px;margin-top:8px}
  .rp-page{padding:28px 20px 32px}
  .rp-head{grid-template-columns:1fr;gap:20px}
  .rp-note{grid-template-columns:28px minmax(0,1fr);gap:16px 12px}
  .rp-fig,.rp-body{grid-column:2}
}
@page{size:A4;margin:12mm}
@media print{
  body.mat-surface{padding:0;background:none}
  .rp-bar{display:none}
  .rp-page{max-width:none;margin:0;padding:0;box-shadow:none}
  .rp-overview{padding:0;background:none}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;
