import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { sheetSvg } from "./drawing";
import { notesInRound, type FeedbackFile, type Note, type Status } from "./feedback";
import { locationLabel, multiply, partLabel, placedRect, placeTarget } from "./page/geometry.js";
import { drawingOf, feedbackFilePath, isAreaShot, readFeedback, snapshotOf } from "./store";

/**
 * The review report: one self-contained HTML page for a style, laid out from the notes pinned on
 * its sketch. It holds the sheet with numbered marks, an index, and one entry per note with a
 * close-up, the note, its reference images and the conversation. It prints to PDF from a browser.
 */

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
type Rect = [number, number, number, number];
type Placed = { tip?: { x: number; y: number }; rect?: Rect };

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
 * Garment mm → sheet mm for each view group (`<g id="front">`, `<g id="back">`) in a sketch, read
 * from the transforms of the groups around it. A view is left out when it isn't in the sketch or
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
  if (!open || close < 0) throw new ReportError("The sketch is not an SVG.");
  const vb = /\bviewBox="([^"]*)"/.exec(open[0])?.[1].split(/[\s,]+/).map(Number);
  if (!vb || vb.length !== 4 || vb.some(Number.isNaN)) throw new ReportError("The sketch has no viewBox.");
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
const hasContent = (n: Note): boolean => n.text.trim() !== "" || n.thread.length > 0 || n.images.some((p) => !isAreaShot(p));


/**
 * Marks for one note, in sheet units: a dashed box for an area, and a numbered pin. `r` is the
 * pin's radius and `u` is a sheet unit that is 1 on an A3 sheet in mm, so line widths keep their look
 * on a sheet of any size.
 */
function marks(n: Note, p: Placed, r: number, u: number): string {
  const cls = `rp-mark rp-${n.status}`;
  let out = "";
  let at = p.tip;
  if (p.rect) {
    const [x1, y1, x2, y2] = p.rect;
    out += `<rect class="${cls} rp-box" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}" ${dash(u)}/>`;
    at = { x: x1, y: y1 };
  }
  if (!at) return out;
  out += `<circle class="${cls} rp-pin" cx="${num(at.x)}" cy="${num(at.y)}" r="${num(r)}" stroke-width="${num(0.35 * u)}"/>`;
  out += `<text class="rp-pin-no" x="${num(at.x)}" y="${num(at.y)}" font-size="${num(r * 0.87)}" dy="0.35em">${noteNo(n)}</text>`;
  return out;
}

const dash = (u: number): string => `stroke-width="${num(0.45 * u)}" stroke-dasharray="${num(1.6 * u)} ${num(1.1 * u)}"`;

function closeUp(n: Note, p: Placed, u: number): string {
  const [x1, y1, x2, y2] = placedRect(n.target, p);
  const w = Math.max(8, (x2 - x1) * 1.3);
  const h = Math.max(8, (y2 - y1) * 1.3);
  const box = `${num((x1 + x2) / 2 - w / 2)} ${num((y1 + y2) / 2 - h / 2)} ${num(w)} ${num(h)}`;
  const spot = p.tip ? `<circle class="rp-spot" cx="${num(p.tip.x)}" cy="${num(p.tip.y)}" r="${num(h * 0.03)}" stroke-width="${num(0.35 * u)}"/>` : "";
  const area = p.rect
    ? `<rect class="rp-mark rp-box rp-${n.status}" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}" ${dash(u)}/>`
    : "";
  return `<svg class="rp-close" viewBox="${box}" role="img" aria-label="Close-up of note ${noteNo(n)}"><use href="#rp-sheet"/>${area}${spot}</svg>`;
}

const day = (iso: string): string => iso.slice(0, 10);

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

export type ReportInput = {
  style: string;
  feedback: FeedbackFile;
  /** The sheet the marks are drawn on: the current sketch, or a round's snapshot. */
  sketchSvg: string;
  /** Only this round's notes, placed where they were recorded on that round's snapshot. */
  round?: number;
  /** A note image as a data URI, or null when it can't be read. */
  image: (path: string) => string | null;
  now: string;
  /** Where the review page is, for a link back to the drawing. Left out of a report written to a file. */
  backHref?: string;
};

export function renderReport(input: ReportInput): string {
  const { style, feedback, round } = input;
  const { viewBox, inner } = splitSvg(input.sketchSvg);
  const views = round === undefined ? viewMatrices(input.sketchSvg) : {};
  const inRound = round === undefined ? feedback.notes : notesInRound(feedback, round);
  const notes = inRound.filter(hasContent);
  const blank = inRound.length - notes.length;
  // A note on the whole sheet is already in sheet units. One on a view is placed through that view's
  // transform, so it stays on the garment after a redraw; on a round's snapshot it is where it was made.
  const place = (n: Note): Placed => {
    const m = n.target.view === "sheet" ? IDENTITY : (views[n.target.view] ?? null);
    return placeTarget(n.target, m, m ? IDENTITY : null);
  };
  const placed = new Map(notes.map((n) => [n.id, place(n)]));
  const pinR = viewBox[2] * 0.011;
  const unit = viewBox[2] / 420;

  const counts = (Object.keys(STATUS_WORD) as Status[])
    .map((s) => [s, notes.filter((n) => n.status === s).length] as const)
    .filter(([, c]) => c > 0)
    .map(([s, c]) => `${c} ${STATUS_WORD[s].toLowerCase()}`);
  const sentAt = round === undefined ? undefined : feedback.rounds.find((r) => r.n === round)?.sentAt;
  const sub = [
    round === undefined ? "Current sketch" : `Round ${round}${sentAt ? `, sent ${day(sentAt)}` : ""}`,
    `${notes.length} ${notes.length === 1 ? "note" : "notes"}${counts.length ? ` (${counts.join(", ")})` : ""}`,
    blank ? `${blank} blank ${blank === 1 ? "note" : "notes"} left out` : "",
    `Made ${day(input.now)}`,
  ].filter(Boolean);

  const index = notes
    .map(
      (n) =>
        `<tr><td class="rp-no"><a href="#note-${noteNo(n)}">${noteNo(n)}</a></td><td>${esc(partLabel(n.target))}</td>` +
        `<td>${esc(firstLine(n))}</td><td class="rp-status rp-${n.status}">${STATUS_WORD[n.status]}</td></tr>`,
    )
    .join("");

  const entries = notes
    .map((n) => {
      const p = placed.get(n.id)!;
      const images = n.images
        .filter((path) => !isAreaShot(path))
        .map((path) => {
          const src = input.image(path);
          return src ? `<img class="rp-ref" src="${src}" alt="Reference image for note ${noteNo(n)}"/>` : `<p class="rp-soft">Missing image: ${esc(path)}</p>`;
        })
        .join("");
      const thread = n.thread
        .map(
          (e) =>
            `<li><span class="rp-by">${e.by === "claude" ? "Claude" : "You"}, ${day(e.at)}${e.commit ? `, commit ${esc(e.commit.slice(0, 7))}` : ""}</span>` +
            `<p>${esc(e.text)}</p></li>`,
        )
        .join("");
      return (
        `<article class="rp-note" id="note-${noteNo(n)}"><div class="rp-fig">${closeUp(n, p, unit)}</div><div class="rp-body">` +
        `<h2><span class="rp-badge rp-${n.status}">${noteNo(n)}</span>${esc(partLabel(n.target))}</h2>` +
        `<p class="rp-soft">${esc(locationLabel(n.target))} · <span class="rp-status rp-${n.status}">${STATUS_WORD[n.status]}</span>` +
        `${n.rounds.length && round === undefined ? ` · ${n.rounds.length === 1 ? "round" : "rounds"} ${n.rounds.join(", ")}` : ""}</p>` +
        (n.text.trim() ? `<p class="rp-text">${esc(n.text.trim())}</p>` : "") +
        (images ? `<div class="rp-refs">${images}</div>` : "") +
        (thread ? `<ol class="rp-thread">${thread}</ol>` : "") +
        `</div></article>`
      );
    })
    .join("");

  const sheet =
    `<svg class="rp-sheet" viewBox="${viewBox.join(" ")}" role="img" aria-label="Sketch of ${esc(style)} with numbered notes">` +
    `<g id="rp-sheet">${inner}</g>${notes.map((n) => marks(n, placed.get(n.id)!, pinR, unit)).join("")}</svg>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(style)} review report</title>
<style>${CSS}</style>
</head>
<body>
<nav class="rp-bar"><span class="rp-brand">${LOGO}<span>calque</span></span>${
    input.backHref ? `<a class="rp-button" href="${esc(input.backHref)}">Back to the drawing</a>` : ""
  }<button class="rp-button" type="button" onclick="print()">Print or save as PDF</button></nav>
<header class="rp-head"><h1>${esc(style)}</h1><p class="rp-kind">Review report</p><p class="rp-soft">${sub.map(esc).join(" · ")}</p></header>
<section class="rp-overview">${sheet}</section>
${notes.length ? `<table class="rp-index"><thead><tr><th>No.</th><th>Where</th><th>Note</th><th>Status</th></tr></thead><tbody>${index}</tbody></table>` : `<p class="rp-soft">No notes to report.</p>`}
<section class="rp-notes">${entries}</section>
</body>
</html>
`;
}

function firstLine(n: Note): string {
  const text = n.text.trim() || n.thread[n.thread.length - 1]?.text.trim() || "(image only)";
  const line = text.split("\n")[0];
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
}

/** Build a style's report from disk. `round` reports that round on its own snapshot. */
export function buildReport(styleDir: string, style: string, opts: { round?: number; now: string; backHref?: string }): string {
  const feedback = readFeedback(styleDir);
  const drawing = opts.round === undefined ? drawingOf(styleDir) : snapshotOf(styleDir, feedback, opts.round);
  if (!drawing) throw new ReportError(`No round ${opts.round} for ${style}.`);
  const image = (rel: string): string | null => {
    const path = feedbackFilePath(styleDir, rel);
    const type = path && MIME[extname(path).toLowerCase()];
    return path && type ? `data:${type};base64,${readFileSync(path).toString("base64")}` : null;
  };
  return renderReport({ style, feedback, sketchSvg: sheetSvg(drawing), round: opts.round, image, now: opts.now, backHref: opts.backHref });
}

const LOGO = `<svg class="rp-mark-logo" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#F3EEE4"/><rect x="11" y="10" width="30" height="38" rx="2.5" fill="none" stroke="#1C1C1C" stroke-width="2.4"/><rect x="23" y="17" width="30" height="38" rx="2.5" fill="#F3EEE4" fill-opacity="0.82" stroke="#1C1C1C" stroke-width="2.4"/><circle cx="38" cy="36" r="9.5" fill="none" stroke="#2F5F9E" stroke-width="1.6" stroke-dasharray="2.5 2.2"/><circle cx="38" cy="36" r="4.2" fill="#2F5F9E"/></svg>`;

// One face (the sketch's own), neutral greys, one muted accent. Every class is prefixed so the
// sketch's own class names (outline, seam, body…) can't collide with the report's.
const CSS = `
:root{--ink:#1f1f1f;--soft:#6b6b6b;--rule:#dcdcdc;--open:#4a4a4a;--answered:#3b6ea8;--done:#8a8a8a}
*{box-sizing:border-box}
body{margin:0 auto;padding:28px 32px 48px;max-width:1040px;background:#fff;color:var(--ink);font:13px/1.45 Helvetica,Arial,"Liberation Sans",sans-serif}
h1{margin:0;font-size:20px;font-weight:600}
h2{margin:0 0 2px;font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px}
p{margin:0 0 6px}
.rp-bar{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 28px;padding-bottom:12px;border-bottom:1px solid var(--rule)}
.rp-brand{display:flex;align-items:center;gap:8px;margin-right:auto;color:#2f5f9e;font-size:18px;font-weight:700;letter-spacing:-.02em;line-height:1}
.rp-mark-logo{width:26px;height:26px;border-radius:6px;box-shadow:0 0 0 1px rgb(0 0 0/.1)}
.rp-button{height:32px;padding:0 12px;display:inline-flex;align-items:center;border:1px solid #c9c9c9;border-radius:6px;background:#fff;color:var(--ink);font:inherit;text-decoration:none;cursor:pointer}
.rp-button:hover{border-color:var(--soft)}
.rp-button:focus-visible{outline:2px solid var(--answered);outline-offset:2px}
.rp-head{padding-bottom:12px;border-bottom:1px solid var(--ink)}
.rp-kind{margin:2px 0 4px;font-weight:600}
.rp-soft{color:var(--soft);font-size:12px}
.rp-overview{margin:16px 0}
.rp-sheet{display:block;width:100%;height:auto;border:1px solid var(--rule)}
.rp-mark{fill:none;stroke:var(--open)}
.rp-mark.rp-answered{stroke:var(--answered)}
.rp-mark.rp-done,.rp-mark.rp-wontfix{stroke:var(--done)}
.rp-pin{fill:var(--open);stroke:#fff}
.rp-pin.rp-answered{fill:var(--answered)}
.rp-pin.rp-done,.rp-pin.rp-wontfix{fill:var(--done)}
.rp-pin-no{fill:#fff;font-weight:600;font-family:Helvetica,Arial,"Liberation Sans",sans-serif;text-anchor:middle}
.rp-spot{fill:none;stroke:var(--answered)}
.rp-index{width:100%;border-collapse:collapse;margin:0 0 20px}
.rp-index th{text-align:left;font-size:12px;font-weight:600;color:var(--soft);border-bottom:1px solid var(--ink);padding:4px 8px 4px 0}
.rp-index td{border-bottom:1px solid var(--rule);padding:5px 8px 5px 0;vertical-align:top}
.rp-index a{color:inherit}
.rp-no{width:36px;font-weight:600}
.rp-status{white-space:nowrap}
.rp-status.rp-draft,.rp-status.rp-sent{color:var(--open)}
.rp-status.rp-answered{color:var(--answered)}
.rp-status.rp-done,.rp-status.rp-wontfix{color:var(--done)}
.rp-note{display:grid;grid-template-columns:240px 1fr;gap:18px;padding:14px 0;border-top:1px solid var(--rule);break-inside:avoid}
.rp-close{display:block;width:100%;height:auto;border:1px solid var(--rule);background:#fff}
.rp-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--open);color:#fff;font-size:12px}
.rp-badge.rp-answered{background:var(--answered)}
.rp-badge.rp-done,.rp-badge.rp-wontfix{background:var(--done)}
.rp-text{margin-top:8px;font-size:14px;white-space:pre-wrap}
.rp-refs{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.rp-ref{max-width:260px;max-height:220px;border:1px solid var(--rule)}
.rp-thread{list-style:none;margin:10px 0 0;padding:0 0 0 10px;border-left:2px solid var(--rule)}
.rp-thread li{margin-bottom:6px}
.rp-thread p{margin:0;white-space:pre-wrap}
.rp-by{color:var(--soft);font-size:12px}
@media (max-width:640px){body{padding:16px}.rp-note{grid-template-columns:1fr}}
@page{size:A4;margin:12mm}
@media print{.rp-bar{margin-bottom:16px;border:0;padding:0}.rp-button{display:none}body{padding:0;max-width:none}.rp-index a{text-decoration:none}}
`;
