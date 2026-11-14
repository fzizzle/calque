import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { FeedbackFile, Note, Status } from "./feedback";
import { apply, locationLabel, multiply, partLabel, placeTarget } from "./page/geometry.js";
import { feedbackFilePath, isAreaShot, readFeedback } from "./store";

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

/** The click area the page captures round a point note, in sheet mm (see CLICK_AREA in geometry.js). */
const POINT_AREA = [28, 20] as const;

/** The note's area on the shown sheet: the box, or the click area round the point. */
function areaOf(p: Placed): Rect {
  if (p.rect) return p.rect;
  const { x, y } = p.tip!;
  return [x - POINT_AREA[0] / 2, y - POINT_AREA[1] / 2, x + POINT_AREA[0] / 2, y + POINT_AREA[1] / 2];
}

/** Marks for one note, in sheet mm: a dashed box for an area, and a numbered pin. `r` is the pin's radius. */
function marks(n: Note, p: Placed, r: number): string {
  const cls = `rp-mark rp-${n.status}`;
  let out = "";
  let at = p.tip;
  if (p.rect) {
    const [x1, y1, x2, y2] = p.rect;
    out += `<rect class="${cls} rp-box" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}"/>`;
    at = { x: x1, y: y1 };
  }
  if (!at) return out;
  out += `<circle class="${cls} rp-pin" cx="${num(at.x)}" cy="${num(at.y)}" r="${num(r)}"/>`;
  out += `<text class="rp-pin-no" x="${num(at.x)}" y="${num(at.y)}" font-size="${num(r * 1.15)}" dy="0.35em">${noteNo(n)}</text>`;
  return out;
}

function closeUp(n: Note, p: Placed): string {
  const [x1, y1, x2, y2] = areaOf(p);
  const w = Math.max(8, (x2 - x1) * 1.3);
  const h = Math.max(8, (y2 - y1) * 1.3);
  const box = `${num((x1 + x2) / 2 - w / 2)} ${num((y1 + y2) / 2 - h / 2)} ${num(w)} ${num(h)}`;
  const spot = p.tip ? `<circle class="rp-spot" cx="${num(p.tip.x)}" cy="${num(p.tip.y)}" r="${num(h * 0.03)}"/>` : "";
  const area = p.rect
    ? `<rect class="rp-mark rp-box rp-${n.status}" x="${num(x1)}" y="${num(y1)}" width="${num(x2 - x1)}" height="${num(y2 - y1)}"/>`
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
};

export function renderReport(input: ReportInput): string {
  const { style, feedback, round } = input;
  const { viewBox, inner } = splitSvg(input.sketchSvg);
  const views = round === undefined ? viewMatrices(input.sketchSvg) : {};
  const inRound = feedback.notes.filter((n) => round === undefined || n.round === round);
  const notes = inRound.filter(hasContent);
  const blank = inRound.length - notes.length;
  const place = (n: Note): Placed => placeTarget(n.target, views[n.target.view] ?? null, views[n.target.view] ? IDENTITY : null);
  const placed = new Map(notes.map((n) => [n.id, place(n)]));
  const pinR = viewBox[2] * 0.011;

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
        `<article class="rp-note" id="note-${noteNo(n)}"><div class="rp-fig">${closeUp(n, p)}</div><div class="rp-body">` +
        `<h2><span class="rp-badge rp-${n.status}">${noteNo(n)}</span>${esc(partLabel(n.target))}</h2>` +
        `<p class="rp-soft">${esc(locationLabel(n.target))} · <span class="rp-status rp-${n.status}">${STATUS_WORD[n.status]}</span>` +
        `${n.round && round === undefined ? ` · round ${n.round}` : ""}</p>` +
        (n.text.trim() ? `<p class="rp-text">${esc(n.text.trim())}</p>` : "") +
        (images ? `<div class="rp-refs">${images}</div>` : "") +
        (thread ? `<ol class="rp-thread">${thread}</ol>` : "") +
        `</div></article>`
      );
    })
    .join("");

  const sheet =
    `<svg class="rp-sheet" viewBox="${viewBox.join(" ")}" role="img" aria-label="Sketch of ${esc(style)} with numbered notes">` +
    `<g id="rp-sheet">${inner}</g>${notes.map((n) => marks(n, placed.get(n.id)!, pinR)).join("")}</svg>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(style)} review report</title>
<style>${CSS}</style>
</head>
<body>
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
export function buildReport(styleDir: string, style: string, opts: { round?: number; now: string }): string {
  const feedback = readFeedback(styleDir);
  let sketchPath = join(styleDir, "sketch.svg");
  if (opts.round !== undefined) {
    const r = feedback.rounds.find((x) => x.n === opts.round);
    const snap = r && feedbackFilePath(styleDir, r.sketchSnapshot);
    if (!snap) throw new ReportError(`No round ${opts.round} for ${style}.`);
    sketchPath = snap;
  }
  const image = (rel: string): string | null => {
    const path = feedbackFilePath(styleDir, rel);
    const type = path && MIME[extname(path).toLowerCase()];
    return path && type ? `data:${type};base64,${readFileSync(path).toString("base64")}` : null;
  };
  return renderReport({ style, feedback, sketchSvg: readFileSync(sketchPath, "utf8"), round: opts.round, image, now: opts.now });
}

// One face (the sketch's own), neutral greys, one muted accent. Every class is prefixed so the
// sketch's own class names (outline, seam, body…) can't collide with the report's.
const CSS = `
:root{--ink:#1f1f1f;--soft:#6b6b6b;--rule:#dcdcdc;--open:#2f6fd0;--answered:#b87503;--done:#8a8a8a}
*{box-sizing:border-box}
body{margin:0 auto;padding:28px 32px 48px;max-width:1040px;background:#fff;color:var(--ink);font:13px/1.45 "Helvetica Neue",Helvetica,Arial,"Liberation Sans",sans-serif}
h1{margin:0;font-size:20px;font-weight:600}
h2{margin:0 0 2px;font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px}
p{margin:0 0 6px}
.rp-head{padding-bottom:12px;border-bottom:1px solid var(--ink)}
.rp-kind{margin:2px 0 4px;font-weight:600}
.rp-soft{color:var(--soft);font-size:12px}
.rp-overview{margin:16px 0}
.rp-sheet{display:block;width:100%;height:auto;border:1px solid var(--rule)}
.rp-mark{fill:none;stroke:var(--open)}
.rp-mark.rp-answered{stroke:var(--answered)}
.rp-mark.rp-done,.rp-mark.rp-wontfix{stroke:var(--done)}
.rp-box{stroke-width:.45;stroke-dasharray:1.6 1.1;vector-effect:none}
.rp-pin{fill:var(--open);stroke:#fff;stroke-width:.35}
.rp-pin.rp-answered{fill:var(--answered)}
.rp-pin.rp-done,.rp-pin.rp-wontfix{fill:var(--done)}
.rp-pin-no{fill:#fff;font:600 4px Helvetica,Arial,sans-serif;text-anchor:middle}
.rp-spot{fill:none;stroke:var(--open);stroke-width:.35}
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
@media print{body{padding:0;max-width:none}.rp-index a{text-decoration:none}}
`;
