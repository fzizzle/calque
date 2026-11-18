// @ts-check
// Review page: shows a design's drawing, lets the user pin notes on it, and sends them to the agent.
import {
  apply,
  intersects,
  invert,
  locationLabel,
  normRect,
  partLabel,
  pickPart,
  multiply as multiplyM,
  placeTarget,
  placedRect,
  clickRect,
  CLICK_AREA,
  clickSize,
  noteRect,
  shotRegion,
} from "./geometry.js";
import { initSettings, settingsQuery } from "./settings.js";

/** @typedef {import("./geometry.js").Target} Target */
/** @typedef {{ by: "user"|"claude", at: string, text: string, commit?: string }} ThreadEntry */
/** @typedef {{ id: string, round: number|null, rounds: number[], status: "draft"|"sent"|"answered"|"done"|"wontfix", target: Target, text: string, images: string[], thread: ThreadEntry[] }} Note */
/** @typedef {{ n: number, sentAt: string, sketchSnapshot: string }} Round */
/** @typedef {{ version: 2, rounds: Round[], notes: Note[] }} Feedback */

const SVGNS = "http://www.w3.org/2000/svg";
const XLINKNS = "http://www.w3.org/1999/xlink";
const ZOOM_MAX = 8;
const DRAG_PX = 4;
const PIN_R = 8; // px on screen
const SHAFT = 16; // px on screen
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const RING = [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4], [-4, -4]];
const WORD = { draft: "Draft", sent: "Sent", answered: "Answered", done: "Done", wontfix: "Won't fix" };
const UNREACHABLE = "Can't reach calque. Start it again with: calque review";
const EMPTY = "Click the drawing to pin a note. Drag to mark an area.";
const STORE_KEY = "calque-design";
const SHOT_PX = 12; // screenshot px per sheet mm
const SHOT_MAX = 1200; // longest screenshot side, px
const DRAWING = "calque-drawing"; // the group that holds the drawing itself, apart from the marks
const THUMB_SRC = "calque-thumb-src"; // a hidden copy of it, which the close-ups show

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const ui = {
  scroll: byId("matScroll"),
  sheet: byId("sheet"),
  matMessage: byId("matMessage"),
  designName: byId("designName"),
  designPick: /** @type {HTMLSelectElement} */ (byId("designPick")),
  rounds: byId("rounds"),
  status: byId("status"),
  notes: byId("notes"),
  send: /** @type {HTMLButtonElement} */ (byId("send")),
  sentLine: byId("sentLine"),
  sentText: byId("sentText"),
  copyCheck: /** @type {HTMLButtonElement} */ (byId("copyCheck")),
  report: /** @type {HTMLAnchorElement} */ (byId("report")),
  zoomIn: /** @type {HTMLButtonElement} */ (byId("zoomIn")),
  zoomOut: /** @type {HTMLButtonElement} */ (byId("zoomOut")),
  zoomFit: /** @type {HTMLButtonElement} */ (byId("zoomFit")),
  toolPin: /** @type {HTMLButtonElement} */ (byId("toolPin")),
  toolHand: /** @type {HTMLButtonElement} */ (byId("toolHand")),
  toolMarks: /** @type {HTMLButtonElement} */ (byId("toolMarks")),
  undo: /** @type {HTMLButtonElement} */ (byId("undo")),
  redo: /** @type {HTMLButtonElement} */ (byId("redo")),
};

export const state = {
  /** @type {string[]} */ designs: [],
  design: "",
  /** @type {Feedback} */ feedback: { version: 2, rounds: [], notes: [] },
  /** @type {SVGSVGElement|null} */ svg: null,
  pinnable: false,
  /** The drawing has no front or back view: notes go on the sheet itself, in its own units. */ sheetMode: false,
  zoom: 1,
  /** The toolbar tool: pin notes, or pan the drawing. @type {"pin"|"hand"} */ tool: "pin",
  /** Space is held: pan for now, whatever the tool. */ spaceHeld: false,
  /** Clear view: annotations are hidden. */ hideMarks: false,
  /** "now" or a round number. @type {"now"|number} */ mode: "now",
  /** @type {string|null} */ selected: null,
  /** The draft note whose next click or drag places it again, instead of pinning a new one. @type {string|null} */ moving: null,
  /** The design's drawing or feedback failed to load; the poll retries. */ loadFailed: false,
};

// ---------- server ----------

/**
 * @param {string} path @param {RequestInit} [init]
 * @param {{ keepStatus?: boolean }} [opts] keepStatus: a success doesn't clear the error line (polling)
 */
export async function api(path, init, opts = {}) {
  let r;
  try {
    r = await fetch(`/api/designs${path}`, init);
  } catch {
    showStatus(UNREACHABLE, true);
    statusFromServer = true;
    throw new Error(UNREACHABLE);
  }
  if (!r.ok) {
    const body = await r.json().catch(() => ({ error: r.statusText }));
    showStatus(body.error, true);
    statusFromServer = true;
    throw new Error(body.error);
  }
  // A call that works clears what a call that failed said. What the page itself said (an image
  // that is too large, a round that is missing) stays until something else is said.
  if (statusFromServer && (!opts.keepStatus || ui.status.textContent === UNREACHABLE)) showStatus("");
  if (r.status === 204) return null;
  return (r.headers.get("content-type") ?? "").includes("json") ? r.json() : r.text();
}

/** @param {string} method @param {unknown} [body] @returns {RequestInit} */
const json = (method, body) => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const designPath = () => `/${encodeURIComponent(state.design)}`;

/** @type {ReturnType<typeof setTimeout>|undefined} */
let statusTimer;
/** The status line shows an error from a call to the server, which the next call that works clears. */
let statusFromServer = false;

/**
 * Say something in the line above the notes. With `action`, a button next to it does that once,
 * and the line clears itself after a while.
 * @param {string} msg @param {boolean} [isError] @param {{ label: string, run: () => void }} [action]
 */
export function showStatus(msg, isError = false, action) {
  clearTimeout(statusTimer);
  statusFromServer = false;
  ui.status.replaceChildren(msg);
  ui.status.hidden = !msg;
  ui.status.classList.toggle("is-error", isError);
  if (!action) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn";
  b.textContent = action.label;
  b.addEventListener("click", () => {
    showStatus("");
    action.run();
  });
  ui.status.append(b);
  statusTimer = setTimeout(() => showStatus(""), 10000);
}

// ---------- drawing ----------

/** @param {Element} el */
const ctm = (el) => /** @type {DOMMatrix} */ (/** @type {SVGGraphicsElement} */ (el).getScreenCTM());

/** The element a view's positions are measured in: its group, or the sheet itself. @param {string} id */
const viewEl = (id) => (id === "sheet" ? state.svg : (state.svg?.querySelector(`#${id}`) ?? null));

/** Counts the sheets shown, so anything drawn from a sheet knows when it has been replaced. */
let sheetGen = 0;

/** Inline an SVG string as the sheet. @param {string} svgText */
export function showDrawing(svgText) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const svg = /** @type {SVGSVGElement} */ (/** @type {unknown} */ (document.importNode(doc.documentElement, true)));
  // A drawing may come from someone else: nothing in it gets to run or to lead anywhere. A link
  // loses its target (even a harmless one would take the page away), and anything that isn't SVG,
  // such as an XHTML iframe riding in the file, goes.
  svg.querySelectorAll("script, foreignObject").forEach((el) => el.remove());
  for (const el of svg.querySelectorAll("*")) if (el.namespaceURI !== SVGNS) el.remove();
  for (const el of [svg, ...svg.querySelectorAll("*")]) {
    if (el.localName === "a") {
      el.removeAttribute("href");
      el.removeAttributeNS(XLINKNS, "href");
    }
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
  }
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Drawing of ${state.design}`);
  // The drawing goes in one group, so the close-ups can show it without the marks drawn over it.
  const drawing = svgEl("g", { id: DRAWING });
  drawing.append(...svg.childNodes);
  svg.append(drawing);
  ui.sheet.replaceChildren(svg);
  state.svg = svg;
  sheetGen++;
  buildThumbSource(drawing);
  state.sheetMode = !svg.querySelector("#front, #back");
  state.pinnable = state.mode === "now";
  ui.sheet.classList.toggle("is-locked", !state.pinnable);
  setMatMessage(state.mode === "now" ? (state.moving ? moveMessage(state.moving) : "") : `Round ${state.mode}, as sent. Switch to Now to add notes.`);
  layout();
}

/**
 * One hidden copy of the drawing that every close-up shows through <use>. The close-ups can't show
 * the sheet on screen itself: the marks drawn on it make the browser lay every close-up out again.
 * The copy keeps its ids, so what it refers to inside itself (clip paths, a PDF's glyphs) still
 * resolves; an id found twice leads to the same thing either way.
 * @param {Element} drawing
 */
function buildThumbSource(drawing) {
  let holder = document.getElementById("thumbHolder");
  if (!holder) {
    holder = /** @type {HTMLElement} */ (/** @type {unknown} */ (document.createElementNS(SVGNS, "svg")));
    holder.id = "thumbHolder";
    holder.setAttribute("aria-hidden", "true");
    holder.setAttribute("class", "thumb-holder");
    document.body.append(holder);
  }
  const copy = /** @type {Element} */ (drawing.cloneNode(true));
  copy.id = THUMB_SRC;
  const defs = svgEl("defs", {});
  defs.append(copy);
  holder.replaceChildren(defs);
}

/** @type {Set<string>} ids of the notes whose close-up shows the drawing as it was sent */
const showSent = new Set();
/** @type {Map<number, Promise<{ url: string, viewBox: [number, number, number, number] } | null>>} */
const roundSheets = new Map();

/** Forget the round snapshots shown as images, and free what holds them. */
function dropRoundSheets() {
  for (const p of roundSheets.values()) p.then((r) => r && URL.revokeObjectURL(r.url));
  roundSheets.clear();
  showSent.clear();
}

/**
 * A round's drawing as an image, for the close-ups. An SVG shown as an image runs nothing and keeps
 * its ids to itself, so it can't collide with the drawing on the sheet. Null when it can't be had.
 * @param {number} round
 */
function roundSheet(round) {
  const cached = roundSheets.get(round);
  if (cached) return cached;
  const design = state.design;
  const made = (async () => {
    try {
      const text = await api(`${designPath()}/drawing.svg?round=${round}`);
      const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
      const box = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
      if (root.localName !== "svg" || box.length !== 4 || box.some((v) => !Number.isFinite(v))) return null;
      const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
      if (design !== state.design) {
        URL.revokeObjectURL(url);
        return null;
      }
      return { url, viewBox: /** @type {[number, number, number, number]} */ (box) };
    } catch {
      return null;
    }
  })();
  roundSheets.set(round, made);
  made.then((r) => {
    if (!r && roundSheets.get(round) === made) roundSheets.delete(round);
  });
  return made;
}

/** A note can be compared once the agent has answered it, while the drawing shown is the current one. @param {Note} n */
function comparable(n) {
  return state.mode === "now" && n.rounds.length > 0 && n.thread.some((e) => e.by === "claude");
}

/** @param {Note} n */
function thumbEl(n) {
  const sent = showSent.has(n.id) && comparable(n);
  // Where the note is on the sheet shown now; where it was made if that can't be worked out.
  const placed = sent ? null : placeNote(n);
  const t = n.target;
  const [x1, y1, x2, y2] = placed ? placedRect(t, placed) : noteRect(t);
  const w = Math.max(8, (x2 - x1) * 1.2);
  const hgt = Math.max(8, (y2 - y1) * 1.2);
  const x = (x1 + x2) / 2 - w / 2;
  const y = (y1 + y2) / 2 - hgt / 2;
  const svg = svgEl("svg", { class: "note-thumb", viewBox: `${x} ${y} ${w} ${hgt}`, role: "img" });
  svg.style.aspectRatio = String(w / hgt);
  svg.setAttribute("aria-label", `Close-up of note ${n.id.slice(1)}`);
  if (sent) {
    const round = n.rounds[n.rounds.length - 1];
    roundSheet(round).then((sheet) => {
      if (sheet) {
        const [vx, vy, vw, vh] = sheet.viewBox;
        svg.insertBefore(svgEl("image", { href: sheet.url, x: vx, y: vy, width: vw, height: vh }), svg.firstChild);
      } else if (showSent.delete(n.id)) {
        showStatus(`Round ${round}'s drawing is missing, so there is nothing to compare.`, true);
        renderNotes();
      }
    });
  } else svg.append(svgEl("use", { href: `#${THUMB_SRC}` }));
  svg.append(svgEl("rect", { class: "thumb-area", x: x1, y: y1, width: x2 - x1, height: y2 - y1 }));
  const tip = placed?.tip ?? (t.kind === "point" ? { x: t.sheetAt[0], y: t.sheetAt[1] } : null);
  if (tip) svg.append(svgEl("circle", { class: "thumb-spot", cx: tip.x, cy: tip.y, r: hgt * 0.025 }));
  const btn = button("", () => focusNote(n));
  btn.className = "note-thumb-btn";
  btn.title = "Zoom to this spot";
  btn.append(svg);
  return btn;
}

/**
 * Render a note's area of the sheet to a PNG, with the area outlined and the clicked spot marked, so
 * the agent sees what the user pointed at. Annotations are left out.
 * @param {Target} target @returns {Promise<Blob|null>}
 */
async function shotPng(target) {
  if (!state.svg) return null;
  const [x, y, w, hgt] = shotRegion(target, clickSize(state.svg.viewBox.baseVal?.width ?? 0) ?? CLICK_AREA);
  const scale = Math.min(SHOT_PX, SHOT_MAX / w, SHOT_MAX / hgt);
  const pw = Math.round(w * scale);
  const ph = Math.round(hgt * scale);
  const clone = /** @type {SVGSVGElement} */ (state.svg.cloneNode(true));
  clone.querySelectorAll(".review-overlay, .review-drag, .review-hover").forEach((el) => el.remove());
  clone.setAttribute("viewBox", `${x} ${y} ${w} ${hgt}`);
  clone.setAttribute("width", String(pw));
  clone.setAttribute("height", String(ph));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = pw;
    canvas.height = ph;
    const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    c.fillStyle = "#fff";
    c.fillRect(0, 0, pw, ph);
    c.drawImage(img, 0, 0, pw, ph);
    /** @param {number} sx @param {number} sy */
    const px = (sx, sy) => [(sx - x) * scale, (sy - y) * scale];
    const [x1, y1, x2, y2] = noteRect(target);
    const [ax, ay] = px(x1, y1);
    const [bx, by] = px(x2, y2);
    // The accent on paper, as the settings have it, so the screenshot matches the pin.
    c.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent-paper").trim() || "#7559ad";
    c.lineWidth = 2;
    c.setLineDash([8, 5]);
    c.strokeRect(ax, ay, bx - ax, by - ay);
    if (target.kind === "point") {
      const [cx, cy] = px(target.sheetAt[0], target.sheetAt[1]);
      c.setLineDash([]);
      c.beginPath();
      c.arc(cx, cy, 6, 0, 2 * Math.PI);
      c.stroke();
    }
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Take the note's area screenshot and store it on the note, for the agent. @param {Note} n */
async function saveAreaShot(n) {
  const png = await shotPng(n.target);
  if (!png) return;
  /** @type {{ path: string }} */
  const r = await api(`${designPath()}/notes/${n.id}/area`, { method: "POST", headers: { "content-type": "image/png" }, body: png });
  const local = findNote(n);
  if (local && !local.images.includes(r.path)) replaceNote({ ...local, images: [r.path, ...local.images] });
}

/** Zoom in on a note and put it in the middle of the view. @param {Note} n */
function focusNote(n) {
  selectNote(n.id, "note");
  if (!state.svg) return;
  const placed = placeNote(n);
  const [x1, y1, x2, y2] = placed ? placedRect(n.target, placed) : noteRect(n.target);
  const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
  if (state.zoom < 3) setZoom(3);
  const at = apply(ctm(state.svg), { x: cx, y: cy });
  const view = ui.scroll.getBoundingClientRect();
  ui.scroll.scrollLeft += at.x - (view.left + ui.scroll.clientWidth / 2);
  ui.scroll.scrollTop += at.y - (view.top + ui.scroll.clientHeight / 2);
  drawOverlay();
}

/** Sheet units per screen px, from the width the sheet was last given, so nothing has to be measured. @param {SVGSVGElement} svg */
function unitsPerPx(svg) {
  const vb = svg.viewBox.baseVal;
  const px = parseFloat(ui.sheet.style.width);
  return vb && vb.width && px ? vb.width / px : 1 / ctm(svg).a;
}

/** @param {string} msg */
function setMatMessage(msg) {
  ui.matMessage.textContent = msg;
  ui.matMessage.hidden = !msg;
}

function fitWidth() {
  const vb = state.svg?.viewBox.baseVal;
  if (!vb || !vb.width) return 600;
  // The mat runs under the toolbar and the notes panel; its padding is the part they leave clear.
  const pad = getComputedStyle(ui.scroll);
  const w = ui.scroll.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
  const h = ui.scroll.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
  return Math.max(240, Math.min(w, (h * vb.width) / vb.height));
}

/**
 * Size the sheet for the current zoom, keeping the same spot of the sheet under a screen point
 * (the middle of the view unless one is given).
 * @param {{x:number,y:number}} [at] client px
 */
export function layout(at) {
  const s = ui.scroll;
  const view = s.getBoundingClientRect();
  const p = at ?? { x: view.left + s.clientWidth / 2, y: view.top + s.clientHeight / 2 };
  const before = ui.sheet.getBoundingClientRect();
  const fx = before.width ? (p.x - before.left) / before.width : 0.5;
  const fy = before.height ? (p.y - before.top) / before.height : 0.5;
  ui.sheet.style.width = `${Math.round(fitWidth() * state.zoom)}px`;
  const after = ui.sheet.getBoundingClientRect();
  s.scrollLeft += after.left + fx * after.width - p.x;
  s.scrollTop += after.top + fy * after.height - p.y;
  ui.zoomOut.disabled = state.zoom <= 1;
  ui.zoomIn.disabled = state.zoom >= ZOOM_MAX;
  // At fit the button shows the fit icon; zoomed in, how far.
  const zoomed = state.zoom > 1;
  ui.zoomFit.classList.toggle("is-zoomed", zoomed);
  /** @type {HTMLElement} */ (ui.zoomFit.querySelector(".zoom-pct")).textContent = zoomed ? `${Math.round(state.zoom * 100)}%` : "";
  drawOverlay();
  scheduleHover();
}

/** @param {number} z @param {{x:number,y:number}} [at] client px to zoom around */
function setZoom(z, at) {
  const next = Math.min(ZOOM_MAX, Math.max(1, z));
  if (Math.abs(next - state.zoom) < 1e-3) return;
  state.zoom = next;
  layout(at);
}

/** Panning wins over pinning: the hand tool, or Space held. */
const panning = () => state.tool === "hand" || state.spaceHeld;

/** @param {"pin"|"hand"} tool */
function setTool(tool) {
  state.tool = tool;
  ui.toolPin.setAttribute("aria-pressed", String(tool === "pin"));
  ui.toolHand.setAttribute("aria-pressed", String(tool === "hand"));
  updateCursor();
}

function updateCursor() {
  ui.scroll.classList.toggle("is-panning", panning());
  scheduleHover();
}

/** Clear view: hide or show every annotation on the drawing. @param {boolean} hide */
function setHideMarks(hide) {
  state.hideMarks = hide;
  ui.toolMarks.setAttribute("aria-pressed", String(hide));
  ui.toolMarks.title = hide ? "Show annotations (A)" : "Hide annotations (A)";
  drawOverlay();
}

// ---------- hit testing ----------

/** @param {Element} el */
function isFillOnly(el) {
  return (el.getAttribute("class") ?? "").endsWith("-fill") || getComputedStyle(el).stroke === "none";
}

/** @param {number} x @param {number} y */
function stackAt(x, y) {
  /** @type {import("./geometry.js").StackEntry[]} */
  const out = [];
  for (const el of document.elementsFromPoint(x, y)) {
    if (!SHAPES.has(el.tagName) || !state.svg?.contains(el) || el.closest(".review-overlay")) continue;
    // On a plain drawing the whole sheet is the view, and a part with no class goes by its id.
    const view = state.sheetMode ? el.closest(`#${DRAWING}`) : el.closest("#front, #back");
    /** @type {string[]} */
    const classes = [];
    for (let n = /** @type {Element|null} */ (el); n && n !== view; n = n.parentElement) {
      classes.push(partName(n));
    }
    const viewId = !view ? null : state.sheetMode ? "sheet" : /** @type {"front"|"back"} */ (view.id);
    out.push({ classes, viewId, fillOnly: isFillOnly(el) });
  }
  return out;
}

/** What a part is called: its classes, or on a plain drawing its id when it has no class. @param {Element} el */
function partName(el) {
  const c = el.getAttribute("class") ?? "";
  return c.trim() || !state.sheetMode ? c : (el.getAttribute("id") ?? "");
}

/** The part under (or within a few px of) a screen point. @param {number} x @param {number} y */
function partAt(x, y) {
  return pickPart(RING.flatMap(([dx, dy]) => stackAt(x + dx, y + dy)));
}

/** The view containing a screen point, else the nearest one. @param {number} x @param {number} y */
function viewNear(x, y) {
  if (state.sheetMode) return "sheet";
  let best = /** @type {"front"|"back"|null} */ (null);
  let bestD = Infinity;
  for (const id of /** @type {const} */ (["front", "back"])) {
    const el = viewEl(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bestD) [best, bestD] = [id, d];
  }
  return best;
}

/** @param {number} v */
const r2 = (v) => Math.round(v * 100) / 100;

/** @param {Element} el @param {number} x @param {number} y @returns {[number, number]} */
function toLocal(el, x, y) {
  const p = apply(invert(ctm(el)), { x, y });
  return [r2(p.x), r2(p.y)];
}

/** The area a click captures now, in sheet units: it shrinks as you zoom in, so it stays the same size on screen. */
function clickNow() {
  return clickSize(state.svg?.viewBox.baseVal?.width ?? 0, state.zoom);
}

/** @param {number} x @param {number} y @returns {Target|null} */
function pointTarget(x, y) {
  // A plain drawing can be pinned anywhere; a garment only on one of its views.
  const hit = partAt(x, y) ?? (state.sheetMode ? { view: /** @type {const} */ ("sheet"), parts: [] } : null);
  if (!hit || !state.svg) return null;
  const view = /** @type {Element} */ (viewEl(hit.view));
  const size = clickNow();
  return { kind: "point", view: hit.view, parts: hit.parts, at: toLocal(view, x, y), sheetAt: toLocal(state.svg, x, y), ...(size ? { size } : {}) };
}

/** @param {{x:number,y:number}} a @param {{x:number,y:number}} b @returns {Target|null} */
function boxTarget(a, b) {
  const id = viewNear(a.x, a.y);
  if (!id || !state.svg) return null;
  const view = /** @type {Element} */ (viewEl(id));
  const screen = normRect(a, b);
  /** @type {string[]} */
  const parts = [];
  for (const el of view.querySelectorAll([...SHAPES].join(","))) {
    const r = el.getBoundingClientRect();
    if (!intersects(screen, [r.left, r.top, r.right, r.bottom])) continue;
    const c = partName(el).trim().replace(/-fill$/, "");
    if (c && !parts.includes(c)) parts.push(c);
  }
  const [lx1, ly1] = toLocal(view, a.x, a.y);
  const [lx2, ly2] = toLocal(view, b.x, b.y);
  const [sx1, sy1] = toLocal(state.svg, a.x, a.y);
  const [sx2, sy2] = toLocal(state.svg, b.x, b.y);
  return {
    kind: "box",
    view: id,
    parts: parts.slice(0, 12),
    box: normRect({ x: lx1, y: ly1 }, { x: lx2, y: ly2 }),
    sheetBox: normRect({ x: sx1, y: sy1 }, { x: sx2, y: sy2 }),
  };
}

// ---------- pins ----------

/** @param {string} tag @param {Record<string, string|number>} attrs */
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
/** @type {{ gen: number, views: Map<string, import("./geometry.js").Matrix|null> }} */
const viewCache = { gen: -1, views: new Map() };

/**
 * A view's own units → sheet units, or null when the sheet has no such view. It depends only on the
 * drawing, not on zoom or scroll, so it is worked out once per sheet: asking the browser for it
 * while notes are being drawn forces a layout each time.
 * @param {string} id
 */
function viewToSheet(id) {
  if (viewCache.gen !== sheetGen) {
    viewCache.gen = sheetGen;
    viewCache.views.clear();
  }
  if (!viewCache.views.has(id)) {
    const view = viewEl(id);
    const svg = state.svg;
    viewCache.views.set(id, view && svg ? multiplyM(invert(ctm(svg)), ctm(view)) : null);
  }
  return viewCache.views.get(id) ?? null;
}

/** Where a note sits on the shown sheet (sheet mm), from garment mm through that sheet's own view transform. */
function placeNote(/** @type {Note} */ n) {
  if (!state.svg) return null;
  const m = viewToSheet(n.target.view);
  if (m) return placeTarget(n.target, m, IDENTITY);
  // No view on this sheet: a round snapshot falls back to where the note was made; a live sheet
  // that didn't render has nowhere to put it.
  return state.mode === "now" ? null : placeTarget(n.target, null, null);
}

function visibleNotes() {
  const mode = state.mode;
  if (mode === "now") return state.feedback.notes;
  return state.feedback.notes.filter((n) => n.rounds.includes(mode));
}

/**
 * Redraw every annotation: a tinted area (the part a click or drag captured) with its number badge
 * on the top-right corner, and a dot at the clicked spot. Badge and line sizes are fixed in screen
 * px, so they are divided by the zoom.
 */
export function drawOverlay() {
  const svg = state.svg;
  if (!svg) return;
  svg.querySelector(".review-overlay")?.remove();
  if (state.hideMarks) return;
  const k = unitsPerPx(svg); // sheet units per screen px
  const g = svgEl("g", { class: "review-overlay" });
  for (const n of visibleNotes()) {
    const at = placeNote(n);
    if (!at) continue;
    const pin = svgEl("g", { class: "review-pin", "data-id": n.id, "data-status": n.status });
    if (n.id === state.selected) pin.classList.add("is-hot");
    const tip = at.tip ? /** @type {{x:number,y:number}} */ (at.tip) : null;
    const [x1, y1, x2, y2] = placedRect(n.target, at);
    pin.append(
      svgEl("rect", {
        class: "area",
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        rx: 4 * k,
        "stroke-width": 1.5 * k,
      }),
    );
    if (tip) pin.append(svgEl("circle", { class: "spot", cx: tip.x, cy: tip.y, r: 2.5 * k, "stroke-width": 1 * k }));
    pin.append(svgEl("circle", { class: "head", cx: x2, cy: y1, r: PIN_R * k, "stroke-width": 1.5 * k }));
    const num = svgEl("text", { class: "num", x: x2, y: y1, "font-size": 10 * k });
    num.textContent = n.id.slice(1);
    pin.append(num);
    const title = svgEl("title", {});
    title.textContent = `${n.id.slice(1)}. ${partLabel(n.target)}`;
    pin.append(title);
    g.append(pin);
  }
  svg.append(g);
}

/** @param {string|null} id */
function hotPin(id) {
  state.svg?.querySelectorAll(".review-pin").forEach((p) => p.classList.toggle("is-hot", p.getAttribute("data-id") === id));
}

// ---------- notes panel ----------

/** @type {{ title: string, has: (n: Note) => boolean, closed?: boolean, bulk?: boolean }[]} */
const GROUPS = [
  { title: "Waiting for you", has: (/** @type {Note} */ n) => n.status === "answered", bulk: true },
  { title: "Drafts", has: (/** @type {Note} */ n) => n.status === "draft" },
  { title: "Sent", has: (/** @type {Note} */ n) => n.status === "sent" },
  { title: "Done and won't fix", has: (/** @type {Note} */ n) => n.status === "done" || n.status === "wontfix", closed: true },
];

/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const saveTimers = new Map();
/** @type {Set<Promise<unknown>>} writes to draft notes still on their way to the server */
const inFlight = new Set();

/**
 * Remember a write until it settles. Send waits for these, so a text save, an area screenshot or an
 * image upload can't arrive after its note has stopped being a draft and be refused.
 * @template T @param {Promise<T>} p @returns {Promise<T>}
 */
function track(p) {
  inFlight.add(p);
  const forget = () => inFlight.delete(p);
  p.then(forget, forget);
  return p;
}
/** @type {Set<string>} note ids with an open reopen box */
const reopening = new Set();
/** @type {Map<string, string>} text typed into each open reopen box */
const reopenText = new Map();

/** @param {Note} n */
function findNote(n) {
  return state.feedback.notes.find((x) => x.id === n.id);
}

/** @param {Note} updated */
function replaceNote(updated) {
  state.feedback = { ...state.feedback, notes: state.feedback.notes.map((n) => (n.id === updated.id ? updated : n)) };
}

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** @param {string} label @param {() => void} onClick */
function button(label, onClick) {
  const b = /** @type {HTMLButtonElement} */ (h("button", "btn", label));
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

/** @param {Note} n */
function imagesEl(n) {
  const box = h("div", "note-images");
  const removable = n.status === "draft" && n.thread.length === 0;
  const shown = n.images.filter((p) => !/-area\.png$/.test(p)); // the close-up above shows the area screenshot
  shown.forEach((p, i) => {
    const wrap = h("span", "note-image");
    const a = /** @type {HTMLAnchorElement} */ (h("a"));
    a.href = `/api/designs${designPath()}/files/${p}`;
    a.target = "_blank";
    a.rel = "noopener";
    const img = /** @type {HTMLImageElement} */ (h("img"));
    img.src = a.href;
    img.alt = `Image attached to note ${n.id.slice(1)}`;
    a.append(img);
    wrap.append(a);
    if (removable) {
      const x = /** @type {HTMLButtonElement} */ (h("button", "note-image-remove"));
      x.type = "button";
      x.title = "Remove image";
      x.setAttribute("aria-label", `Remove image ${i + 1} from note ${n.id.slice(1)}`);
      const icon = svgEl("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
      icon.append(svgEl("path", { d: "M6 6l12 12M18 6 6 18" }));
      x.append(icon);
      x.addEventListener("click", () => track(removeImage(n, p)).catch(() => {}));
      wrap.append(x);
    }
    box.append(wrap);
  });
  return box;
}

/** Take one image off a draft: the server deletes the file, then the panel forgets it. @param {Note} n @param {string} path */
async function removeImage(n, path) {
  await api(`${designPath()}/notes/${n.id}/images/${encodeURIComponent(path.replace(/^feedback\//, ""))}`, { method: "DELETE" });
  const local = state.feedback.notes.find((x) => x.id === n.id);
  if (local) replaceNote({ ...local, images: local.images.filter((p) => p !== path) });
  renderNotes();
}

/** @param {Note} n */
function threadEl(n) {
  const ol = h("ol", "thread");
  for (const e of n.thread) {
    const li = h("li", e.by === "claude" ? "by-agent" : "by-user");
    li.append(h("span", "who", e.by === "claude" ? (e.commit ? `Agent, in ${e.commit.slice(0, 7)}` : "Agent") : "You"));
    li.append(document.createTextNode(e.text));
    ol.append(li);
  }
  return ol;
}

function trySend() {
  if (!ui.send.disabled && state.mode === "now") sendNotes().catch(() => {});
}

/** @param {Note} n */
function draftArea(n) {
  const ta = /** @type {HTMLTextAreaElement} */ (h("textarea"));
  ta.value = n.text;
  ta.placeholder = "What's wrong here? Paste or drop an image to attach it.";
  ta.enterKeyHint = "done";
  ta.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      trySend();
    } else if (!e.shiftKey) {
      e.preventDefault(); // Enter finishes the note; Shift+Enter makes a new line
      ta.blur();
    }
  });
  ta.setAttribute("aria-label", `Note ${n.id.slice(1)}`);
  ta.dataset.id = n.id;
  ta.addEventListener("input", () => {
    const local = findNote(n);
    if (local) replaceNote({ ...local, text: ta.value });
    updateSend();
    clearTimeout(saveTimers.get(n.id));
    saveTimers.set(
      n.id,
      setTimeout(() => {
        saveTimers.delete(n.id);
        track(api(`${designPath()}/notes/${n.id}`, json("PATCH", { text: ta.value }))).catch(() => {});
      }, 400),
    );
  });
  ta.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.some((f) => f.type.startsWith("image/"))) return;
    e.preventDefault();
    track(attachImages(n, files)).catch(() => {});
  });
  ta.addEventListener("dragover", (e) => e.preventDefault());
  ta.addEventListener("drop", (e) => {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.length) return;
    e.preventDefault();
    track(attachImages(n, files)).catch(() => {});
  });
  return ta;
}

/** @param {Note} n */
function actionsEl(n) {
  const box = h("div", "note-actions");
  if (n.status === "draft" && n.thread.length === 0) box.append(button("Move", () => startMove(n)), button("Delete", () => deleteNote(n)));
  if (n.status === "answered" || n.status === "wontfix") box.append(button("Mark done", () => markDone(n)));
  if (n.status !== "draft" && n.status !== "sent" && !reopening.has(n.id)) {
    box.append(
      button("Reopen", () => {
        reopening.add(n.id);
        renderNotes();
        /** @type {HTMLTextAreaElement|null} */ (ui.notes.querySelector(`textarea[data-reopen="${n.id}"]`))?.focus();
      }),
    );
  }
  return box;
}

/** @param {Note} n */
function reopenBox(n) {
  const wrap = h("div");
  const ta = /** @type {HTMLTextAreaElement} */ (h("textarea"));
  ta.placeholder = "What's still wrong?";
  ta.setAttribute("aria-label", `Reply to note ${n.id.slice(1)}`);
  ta.dataset.reopen = n.id;
  // The text lives in `reopenText`, not in this element: a re-render can swap the element out.
  ta.value = reopenText.get(n.id) ?? "";
  ta.addEventListener("input", () => reopenText.set(n.id, ta.value));
  ta.enterKeyHint = "send";
  ta.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    go.click();
  });
  const go = button("Reopen with reply", async () => {
    const text = reopenText.get(n.id) ?? "";
    if (!text.trim()) {
      /** @type {HTMLTextAreaElement|null} */ (ui.notes.querySelector(`textarea[data-reopen="${n.id}"]`))?.focus();
      return;
    }
    replaceNote(await api(`${designPath()}/notes/${n.id}/reopen`, json("POST", { text })));
    reopening.delete(n.id);
    reopenText.delete(n.id);
    renderNotes();
    drawOverlay();
  });
  const cancel = button("Cancel", () => {
    reopening.delete(n.id);
    reopenText.delete(n.id);
    renderNotes();
  });
  const actions = h("div", "note-actions");
  actions.append(go, cancel);
  wrap.append(ta, actions);
  return wrap;
}

/** As sent / Now, under the close-up of a note the agent has answered. @param {Note} n */
function compareEl(n) {
  const wrap = h("div", "well compare");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", `Drawing version for note ${n.id.slice(1)}`);
  const sent = showSent.has(n.id);
  /** @param {string} label @param {boolean} chosen @param {boolean} value */
  const key = (label, chosen, value) => {
    const b = button(label, () => {
      if (value) showSent.add(n.id);
      else showSent.delete(n.id);
      renderNotes();
    });
    b.className = "";
    b.setAttribute("aria-pressed", String(chosen));
    return b;
  };
  wrap.append(key("As sent", sent, true), key("Now", !sent, false));
  return wrap;
}

/** @param {Note} n */
function noteEl(n) {
  const el = h("article", "note");
  el.dataset.id = n.id;
  el.dataset.status = n.status;
  if (n.id === state.selected) el.classList.add("is-selected");
  const pin = button(n.id.slice(1), () => selectNote(n.id, "pin"));
  pin.className = "note-pin";
  pin.setAttribute("aria-label", `Show pin ${n.id.slice(1)} on the drawing`);
  const body = h("div", "note-body");
  const where = h("p", "note-where", `${partLabel(n.target)} `);
  where.append(h("span", "word", WORD[n.status]));
  body.append(where, h("p", "note-loc", locationLabel(n.target)), thumbEl(n));
  if (comparable(n)) body.append(compareEl(n));
  if (n.status === "draft" && n.thread.length === 0) {
    body.append(draftArea(n), h("p", "note-hint", "Enter finishes the note, Shift+Enter starts a new line. Ctrl+Enter sends."));
  }
  else if (n.text) body.append(h("p", "note-text", n.text));
  body.append(imagesEl(n), threadEl(n));
  if (n.status === "draft" && n.thread.length > 0) body.append(h("p", "note-hint", "Goes out with your next Send."));
  if (reopening.has(n.id)) body.append(reopenBox(n));
  body.append(actionsEl(n));
  el.append(pin, body);
  el.addEventListener("mouseenter", () => hotPin(n.id));
  el.addEventListener("mouseleave", () => hotPin(state.selected));
  return el;
}

/** @type {Map<string, { key: string, el: HTMLElement }>} the note elements on the page, by note id */
const noteEls = new Map();
/** @type {Map<string, HTMLElement>} the group elements on the page, by title */
const groupEls = new Map();

/**
 * Make `parent`'s children from `from` onwards exactly `wanted`, in order, moving only the ones
 * that are out of place. Moving a note redraws its close-up, so the fewer moves the better.
 * @param {Element} parent @param {Element|null} from @param {Element[]} wanted
 */
function arrange(parent, from, wanted) {
  let at = from;
  for (const el of wanted) {
    if (el === at) at = at.nextElementSibling;
    else parent.insertBefore(el, at);
  }
  while (at) {
    const next = at.nextElementSibling;
    at.remove();
    at = next;
  }
}

/** Everything a note's element is drawn from. While it stays the same, the element is kept. @param {Note} n */
function noteKey(n) {
  // The text of a draft lives in its textarea, so typing doesn't count as a change.
  const typed = n.status === "draft" && n.thread.length === 0;
  return JSON.stringify([typed ? { ...n, text: "" } : n, reopening.has(n.id), showSent.has(n.id), state.mode, state.design, sheetGen]);
}

/**
 * Bring the notes list up to date. Only notes that changed are rebuilt; the rest keep their
 * elements, so a reply to one note costs one note. A textarea being typed in keeps its caret.
 */
export function renderNotes() {
  dropStaleMove();
  const active = /** @type {HTMLElement|null} */ (document.activeElement);
  const kept = active instanceof HTMLTextAreaElement && (active.dataset.id || active.dataset.reopen) ? active : null;

  const notes = visibleNotes();
  const groups = GROUPS.map((g) => ({
    g,
    list: notes.filter(g.has).sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))),
  })).filter((x) => x.list.length);

  for (const n of notes) {
    const key = noteKey(n);
    const old = noteEls.get(n.id);
    if (old?.key === key) {
      // A kept draft shows what the file says, unless the user is in the middle of typing it.
      const ta = /** @type {HTMLTextAreaElement|null} */ (old.el.querySelector("textarea[data-id]"));
      if (ta && ta !== active && !saveTimers.has(n.id) && ta.value !== n.text) ta.value = n.text;
      continue;
    }
    const el = noteEl(n);
    if (old?.el.isConnected) old.el.replaceWith(el);
    noteEls.set(n.id, { key, el });
  }
  const shown = new Set(notes.map((n) => n.id));
  for (const id of [...noteEls.keys()]) if (!shown.has(id)) noteEls.delete(id);

  /** @type {Element[]} */
  const top = [];
  if (notes.length === 0) top.push(h("p", "empty", state.mode === "now" ? EMPTY : "No notes in this round."));
  for (const { g, list } of groups) {
    let group = groupEls.get(g.title);
    if (!group) {
      group = h(g.closed ? "details" : "section", "group");
      group.append(h(g.closed ? "summary" : "h2"));
      groupEls.set(g.title, group);
    }
    const head = /** @type {HTMLElement} */ (group.firstElementChild);
    const title = `${g.title} (${list.length})`;
    if (head.dataset.title !== title) {
      head.dataset.title = title;
      head.replaceChildren(g.title, h("span", "count", String(list.length)));
      if (g.bulk && list.length > 1) head.append(button("Mark all done", () => markAllDone().catch(() => {})));
      head.setAttribute("aria-label", title);
    }
    arrange(group, head.nextElementSibling, list.map((n) => /** @type {{ el: HTMLElement }} */ (noteEls.get(n.id)).el));
    top.push(group);
  }
  arrange(ui.notes, ui.notes.firstElementChild, top);

  for (const el of ui.notes.querySelectorAll(".note")) el.classList.toggle("is-selected", el.getAttribute("data-id") === state.selected);
  if (kept && document.activeElement !== kept) {
    // The note being typed in was rebuilt or moved: put the very same textarea back, caret and all.
    if (!kept.isConnected) {
      const sel = kept.dataset.id ? `textarea[data-id="${kept.dataset.id}"]` : `textarea[data-reopen="${kept.dataset.reopen}"]`;
      ui.notes.querySelector(sel)?.replaceWith(kept);
    }
    if (kept.isConnected) kept.focus();
  }
  updateSend();
}

/** Same rule as `isBlank` in src/feedback.ts, which the page can't import. @param {Note} n */
const isBlank = (n) => !n.text.trim() && n.thread.length === 0 && !n.images.some((p) => !/-area\.png$/.test(p));

const blankDrafts = () => state.feedback.notes.filter((n) => n.status === "draft" && isBlank(n)).length;

/** What the last Send on this design says to tell the agent; empty until then. */
let sentMessage = "";

function updateSend() {
  const ready = state.feedback.notes.filter((n) => n.status === "draft" && !isBlank(n)).length;
  ui.send.hidden = state.mode !== "now";
  ui.sentLine.hidden = state.mode !== "now" || !sentMessage;
  ui.send.disabled = ready === 0;
  ui.send.textContent = ready === 0 ? "Nothing to send" : `Send ${ready} ${ready === 1 ? "note" : "notes"}`;
}

/** @param {string|null} id @param {"pin"|"note"} from */
function selectNote(id, from) {
  state.selected = id;
  ui.notes.querySelectorAll(".note").forEach((el) => el.classList.toggle("is-selected", el.getAttribute("data-id") === id));
  hotPin(id);
  if (from === "pin") {
    const el = ui.notes.querySelector(`.note[data-id="${id}"]`);
    if (el?.closest("details")) /** @type {HTMLDetailsElement} */ (el.closest("details")).open = true;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

// ---------- actions ----------

/**
 * A step that can be taken back. Running it does the opposite of what was done and gives the step
 * that would redo it, or nothing when it could not be done.
 * @typedef {{ run: () => Promise<Step|null|undefined> }} Step
 */

/**
 * What Undo takes back and Redo does again, newest last: pinning a note, moving one and deleting
 * one. Sending can't be taken back, since the notes have gone to the agent; typing has the text
 * box's own undo.
 */
const steps = { undo: /** @type {Step[]} */ ([]), redo: /** @type {Step[]} */ ([]) };

function updateHistoryButtons() {
  ui.undo.disabled = steps.undo.length === 0;
  ui.redo.disabled = steps.redo.length === 0;
}

/** A new action by the user: it can be undone, and whatever was waiting to be redone no longer applies. @param {Step} step */
function remember(step) {
  steps.undo.push(step);
  steps.redo.length = 0;
  updateHistoryButtons();
}

/** @param {"undo"|"redo"} which */
async function stepBack(which) {
  const step = steps[which].pop();
  if (!step) return showStatus(which === "undo" ? "Nothing to undo." : "Nothing to redo.");
  const opposite = await step.run().catch(() => null);
  if (opposite) steps[which === "undo" ? "redo" : "undo"].push(opposite);
  updateHistoryButtons();
}

/** Taking back a pin: delete the note, if it is still only a draft. @param {Note} note @returns {Step} */
const unpin = (note) => ({
  run: async () => {
    const now = findNote(note);
    if (!now) return null;
    if (now.status !== "draft" || now.thread.length) {
      showStatus(`Note ${note.id.slice(1)} has been sent, so it stays.`);
      return null;
    }
    return putBack(await removeNote(now));
  },
});

/** Taking back a delete: pin the note again, in the same place and with its words. @param {Note} gone @returns {Step} */
const putBack = (gone) => ({ run: async () => unpin(await addNote(gone.target, gone.text)) });

/** Pin a note. @param {Target} target @param {string} [text] @returns {Promise<Note>} */
async function addNote(target, text = "") {
  if (state.hideMarks) setHideMarks(false); // show the pin you just placed
  /** @type {Note} */
  const note = await api(`${designPath()}/notes`, json("POST", { target, text }));
  state.feedback = { ...state.feedback, notes: [...state.feedback.notes, note] };
  state.selected = note.id;
  renderNotes();
  drawOverlay();
  const ta = /** @type {HTMLTextAreaElement|null} */ (ui.notes.querySelector(`textarea[data-id="${note.id}"]`));
  ta?.focus();
  ta?.scrollIntoView({ block: "nearest" });
  track(saveAreaShot(note)).catch(() => showStatus("Couldn't save the area screenshot. The note itself is saved.", true));
  return note;
}

/** Delete a draft note. Gives the note as it was. @param {Note} n @returns {Promise<Note>} */
async function removeNote(n) {
  clearTimeout(saveTimers.get(n.id));
  saveTimers.delete(n.id);
  const gone = findNote(n) ?? n;
  if (state.moving === n.id) cancelMove();
  await api(`${designPath()}/notes/${n.id}`, { method: "DELETE" });
  state.feedback = { ...state.feedback, notes: state.feedback.notes.filter((x) => x.id !== n.id) };
  if (state.selected === n.id) state.selected = null;
  renderNotes();
  drawOverlay();
  return gone;
}

/** @param {string} id */
const moveMessage = (id) => `Click or drag where note ${id.slice(1)} should go. Esc cancels.`;

/** The next click or drag places this note again. @param {Note} n */
function startMove(n) {
  state.moving = n.id;
  setTool("pin"); // with the Pan tool a click would pan
  if (state.hideMarks) setHideMarks(false);
  setMatMessage(moveMessage(n.id));
}

/** An armed move only holds while its note is still a never-sent draft. */
function dropStaleMove() {
  const n = state.feedback.notes.find((x) => x.id === state.moving);
  if (state.moving && (!n || n.status !== "draft" || n.thread.length)) cancelMove();
}

function cancelMove() {
  if (!state.moving) return;
  state.moving = null;
  setMatMessage("");
}

/**
 * Put a draft note somewhere else, keeping its words and images. Gives the target it had before.
 * @param {string} id @param {Target} target @returns {Promise<Target>}
 */
async function retarget(id, target) {
  const was = state.feedback.notes.find((x) => x.id === id)?.target;
  /** @type {Note} */
  const note = await track(api(`${designPath()}/notes/${id}`, json("PATCH", { target })));
  replaceNote(note);
  track(saveAreaShot(note)).catch(() => showStatus("Couldn't save the area screenshot. The note itself is saved.", true));
  renderNotes();
  drawOverlay();
  return was ?? target;
}

/** Taking back a move, or doing it again: retarget the note, if it is still a draft. @param {string} id @param {Target} target @returns {Step} */
const moved = (id, target) => ({
  run: async () => {
    const now = state.feedback.notes.find((x) => x.id === id);
    if (!now || now.status !== "draft" || now.thread.length) return null;
    return moved(id, await retarget(id, target));
  },
});

/** The user places a note again. @param {string} id @param {Target} target */
async function moveNote(id, target) {
  cancelMove();
  remember(moved(id, await retarget(id, target)));
}

/** The user pins a note. @param {Target} target */
async function createNote(target) {
  remember(unpin(await addNote(target)));
}

/** The user deletes a note. @param {Note} n */
async function deleteNote(n) {
  const gone = await removeNote(n);
  remember(putBack(gone));
  // Words are worth a second chance in plain sight, as well as in Undo.
  if (gone.text.trim()) showStatus(`Deleted note ${n.id.slice(1)}.`, false, { label: "Undo", run: () => stepBack("undo") });
}

/** The Delete key on the note picked on the drawing. Only a note that hasn't been sent can go. */
function deleteSelected() {
  const n = state.feedback.notes.find((x) => x.id === state.selected);
  if (!n || state.mode !== "now") return;
  const no = n.id.slice(1);
  if (n.status !== "draft" || n.thread.length) {
    showStatus(`Note ${no} has been sent, so it stays. Reopen it to add to it.`);
    return;
  }
  // An attached image can't be put back, so ask first.
  if (n.images.some((p) => !/-area\.png$/.test(p)) && !confirm(`Delete note ${no} and its attached image?`)) return;
  deleteNote(n).catch(() => {});
}

/** @param {Note} n */
async function markDone(n) {
  replaceNote(await api(`${designPath()}/notes/${n.id}/done`, json("POST")));
  renderNotes();
  drawOverlay();
}

/** Close every answered note on show, one after the other; the first failure stops it. */
async function markAllDone() {
  const answered = visibleNotes().filter((n) => n.status === "answered");
  try {
    for (const n of answered) replaceNote(await api(`${designPath()}/notes/${n.id}/done`, json("POST")));
  } finally {
    renderNotes();
    drawOverlay();
  }
}

async function flushSaves() {
  const pendingSaves = [...saveTimers.keys()];
  for (const id of pendingSaves) {
    clearTimeout(saveTimers.get(id));
    saveTimers.delete(id);
    const n = state.feedback.notes.find((x) => x.id === id);
    if (n) await api(`${designPath()}/notes/${id}`, json("PATCH", { text: n.text }));
  }
}

async function sendNotes() {
  ui.send.disabled = true;
  try {
    await flushSaves();
    await Promise.allSettled([...inFlight]);
    const blank = blankDrafts();
    /** @type {Round} */
    const round = await api(`${designPath()}/send`, json("POST"));
    state.feedback = await api(`${designPath()}/feedback`);
    sentMessage = `Sent round ${round.n}. ${
      blank ? `${blank} blank ${blank === 1 ? "note left as a draft" : "notes left as drafts"}. ` : ""
    }Tell your agent: check feedback`;
    ui.sentText.textContent = sentMessage;
    ui.copyCheck.textContent = "Copy";
    renderAll();
  } finally {
    updateSend();
  }
}

export function renderAll() {
  renderRounds();
  renderNotes();
  drawOverlay();
}

/** Now / Round N toggle: a round shows the drawing as it was when that round was sent. */
export function renderRounds() {
  if (!state.feedback.rounds.length) return ui.rounds.replaceChildren();
  /** @type {("now"|number)[]} */
  const modes = ["now", ...state.feedback.rounds.map((r) => r.n)];
  ui.rounds.replaceChildren(
    ...modes.map((m) => {
      const b = button(m === "now" ? "Now" : `Round ${m}`, () => setMode(m).catch(() => {}));
      b.className = "";
      b.setAttribute("aria-pressed", String(state.mode === m));
      return b;
    }),
  );
}

/** Counts the modes asked for, so a drawing that arrives after a later ask is left out. */
let modeAsks = 0;

/**
 * Show the drawing as it is now, or as a round was sent. The page changes mode only once that
 * drawing has arrived; if it can't be had, the page stays as it was and the status line says why.
 * @param {"now"|number} mode
 */
async function setMode(mode) {
  const ask = ++modeAsks;
  if (mode === state.mode) return;
  const design = state.design;
  const path = `${designPath()}/drawing.svg${mode === "now" ? "" : `?round=${mode}`}`;
  const svg = await api(path);
  if (state.design !== design || ask !== modeAsks) return;
  state.mode = mode;
  cancelMove();
  showSent.clear();
  reopening.clear();
  reopenText.clear();
  showDrawing(svg);
  renderAll();
}

// ---------- live updates ----------

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** @type {{ design: string, drawing: number, feedback: number } | null} */
let lastStamp = null;

/** Swap in a new drawing as soon as it arrives. Pins are re-placed on it, and the close-ups redrawn. */
async function refreshDrawing() {
  const design = state.design;
  const svg = await api(`${designPath()}/drawing.svg`);
  if (state.design !== design || state.mode !== "now") return;
  showDrawing(svg);
  renderNotes();
}

/** Take the file from disk, keeping any text the user is typing or hasn't saved yet. */
async function refreshFeedback() {
  const design = state.design;
  /** @type {Feedback} */
  const fresh = await api(`${designPath()}/feedback`);
  if (state.design !== design) return;
  const before = new Map(state.feedback.notes.map((n) => [n.id, n]));
  const active = document.activeElement instanceof HTMLTextAreaElement ? document.activeElement.dataset.id : undefined;
  const notes = fresh.notes.map((n) => {
    const local = before.get(n.id);
    const typing = n.status === "draft" && local?.status === "draft" && (saveTimers.has(n.id) || active === n.id);
    return typing && local ? { ...n, text: local.text } : n;
  });
  const next = { ...fresh, notes };
  // Most changes to the file are this page's own saves, which it already shows.
  if (JSON.stringify(next) === JSON.stringify(state.feedback)) return;
  const arrived = notes.filter((n) => n.status !== "draft" && n.status !== "sent" && before.get(n.id)?.status === "sent");
  state.feedback = next;
  renderAll();
  if (!reducedMotion()) {
    for (const n of arrived) {
      state.svg?.querySelector(`.review-pin[data-id="${n.id}"]`)?.classList.add("is-new");
      ui.notes.querySelector(`.note[data-id="${n.id}"]`)?.classList.add("is-new");
    }
  }
}

/** Stamps are handled one at a time, in the order they arrive. */
let checking = Promise.resolve();

/**
 * Act on a design's stamp: fetch whichever of the drawing and the notes has changed since the last one.
 * @param {string} design @param {{ drawing: number, feedback: number }} s
 */
function onStamp(design, s) {
  checking = checking
    .then(async () => {
      if (design !== state.design || state.loadFailed) return;
      if (lastStamp?.design === design) {
        if (s.drawing !== lastStamp.drawing && state.mode === "now") await refreshDrawing();
        if (s.feedback !== lastStamp.feedback) await refreshFeedback();
      }
      lastStamp = { design, ...s };
    })
    .catch(() => {}); // the status line already says what went wrong; the next stamp tries again
  return checking;
}

/** @type {EventSource|null} the server's stream of changes for the design on screen */
let live = null;
let liveDesign = "";

/** Listen for changes to the design on screen. The server sends a stamp the moment a file changes. */
function listen() {
  if (live && liveDesign === state.design && live.readyState !== EventSource.CLOSED) return;
  live?.close();
  live = null;
  liveDesign = state.design;
  if (!state.design) return;
  const design = state.design;
  live = new EventSource(`/api/designs${designPath()}/events`);
  live.onmessage = (e) => {
    try {
      onStamp(design, JSON.parse(e.data));
    } catch {
      // not a stamp
    }
  };
}

/**
 * Every 2 seconds: retry a design that failed to load, and, only while the live stream is down,
 * ask for the stamp instead. With the stream up this does nothing.
 */
async function poll() {
  try {
    const design = state.design;
    if (design && state.loadFailed) {
      await loadDesign(); // retry until the design loads (e.g. its feedback.json has been fixed)
    } else if (design) {
      listen();
      if (live?.readyState !== EventSource.OPEN) {
        await onStamp(design, await api(`${designPath()}/stamp`, undefined, { keepStatus: true }));
      }
    }
  } catch {
    // The status line already says what went wrong; keep trying.
  }
  setTimeout(poll, 2000);
}

// ---------- images ----------

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** @param {Note} n @param {File[]} files */
async function attachImages(n, files) {
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (!images.length) return;
  for (const f of images) {
    if (!IMAGE_TYPES.includes(f.type)) {
      showStatus("Only PNG, JPEG or WebP images can be attached.", true);
      continue;
    }
    if (f.size > 10 * 1024 * 1024) {
      showStatus(`${f.name || "That image"} is over 10 MB. Attach a smaller one.`, true);
      continue;
    }
    /** @type {{ path: string }} */
    const r = await api(`${designPath()}/notes/${n.id}/images`, { method: "POST", headers: { "content-type": f.type }, body: f });
    const local = state.feedback.notes.find((x) => x.id === n.id);
    if (local) replaceNote({ ...local, images: [...local.images, r.path] });
  }
  renderNotes();
}

// ---------- pointer ----------

/** @type {{ x: number, y: number, moved: boolean, id: number } | null} */
let drag = null;

function dragRect(/** @type {{x:number,y:number}} */ a, /** @type {{x:number,y:number}} */ b) {
  const svg = state.svg;
  if (!svg) return;
  svg.querySelector(".review-drag")?.remove();
  const inv = invert(ctm(svg));
  const [x1, y1, x2, y2] = normRect(apply(inv, a), apply(inv, b));
  const k = 1 / ctm(svg).a;
  svg.append(
    svgEl("rect", {
      class: "review-drag",
      x: x1,
      y: y1,
      width: x2 - x1,
      height: y2 - y1,
      "stroke-width": 1.5 * k,
      "stroke-dasharray": `${6 * k} ${4 * k}`,
    }),
  );
}

ui.sheet.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const pin = /** @type {Element} */ (e.target).closest?.(".review-pin");
  if (pin && !state.spaceHeld && !state.moving) {
    selectNote(/** @type {string} */ (pin.getAttribute("data-id")), "pin");
    return;
  }
  if (!state.pinnable || panning()) return;
  drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  ui.sheet.setPointerCapture(e.pointerId);
});

// ---------- hover: show what a click would capture ----------

/** @type {{ x: number, y: number, onPin: boolean } | null} */
let hoverAt = null;
let hoverFrame = 0;

function scheduleHover() {
  if (!hoverFrame) hoverFrame = requestAnimationFrame(updateHover);
}

/** Over the garment with the Pin tool: a crosshair, and a faint outline of the area a click captures. */
function updateHover() {
  hoverFrame = 0;
  const svg = state.svg;
  svg?.querySelector(".review-hover")?.remove();
  const p = hoverAt;
  const over = !!p && !!svg && state.pinnable && !panning() && !drag && !p.onPin && (state.sheetMode || !!partAt(p.x, p.y));
  ui.sheet.classList.toggle("is-over-garment", over);
  if (!over || !svg || !p) return;
  const at = apply(invert(ctm(svg)), p);
  const [x1, y1, x2, y2] = clickRect(at.x, at.y, clickNow());
  const k = 1 / ctm(svg).a;
  svg.append(
    svgEl("rect", {
      class: "review-hover",
      x: x1,
      y: y1,
      width: x2 - x1,
      height: y2 - y1,
      rx: 4 * k,
      "stroke-width": 1 * k,
      "stroke-dasharray": `${4 * k} ${3 * k}`,
    }),
  );
}

ui.sheet.addEventListener("pointerleave", () => {
  hoverAt = null;
  scheduleHover();
});

ui.sheet.addEventListener("pointermove", (e) => {
  if (!drag) {
    hoverAt = { x: e.clientX, y: e.clientY, onPin: !!(/** @type {Element} */ (e.target).closest?.(".review-pin")) };
    scheduleHover();
    return;
  }
  if (e.pointerId !== drag.id) return;
  if (!drag.moved) state.svg?.querySelector(".review-hover")?.remove();
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
  drag.moved = true;
  dragRect(drag, { x: e.clientX, y: e.clientY });
});

ui.sheet.addEventListener("pointerup", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  state.svg?.querySelector(".review-drag")?.remove();
  const target = d.moved ? boxTarget(d, { x: e.clientX, y: e.clientY }) : pointTarget(e.clientX, e.clientY);
  if (!target) return;
  const placing = state.moving ? moveNote(state.moving, target) : createNote(target);
  placing.catch(() => {});
});

ui.sheet.addEventListener("pointercancel", () => {
  drag = null;
  state.svg?.querySelector(".review-drag")?.remove();
});

// ---------- navigation: pan and zoom ----------

/** @type {{ x: number, y: number, left: number, top: number, id: number } | null} */
let pan = null;

// Pan with the hand tool, with Space held, or with the middle button. Pins stay clickable with the hand.
ui.scroll.addEventListener("pointerdown", (e) => {
  const middle = e.button === 1;
  if (!middle && !(e.button === 0 && panning())) return;
  if (!middle && !state.spaceHeld && /** @type {Element} */ (e.target).closest?.(".review-pin")) return;
  e.preventDefault();
  pan = { x: e.clientX, y: e.clientY, left: ui.scroll.scrollLeft, top: ui.scroll.scrollTop, id: e.pointerId };
  ui.scroll.setPointerCapture(e.pointerId);
  ui.scroll.classList.add("is-grabbing");
});

ui.scroll.addEventListener("pointermove", (e) => {
  if (!pan || e.pointerId !== pan.id) return;
  ui.scroll.scrollLeft = pan.left - (e.clientX - pan.x);
  ui.scroll.scrollTop = pan.top - (e.clientY - pan.y);
});

const endPan = () => {
  pan = null;
  ui.scroll.classList.remove("is-grabbing");
};
ui.scroll.addEventListener("pointerup", endPan);
ui.scroll.addEventListener("pointercancel", endPan);
// Middle-click on Linux pastes or starts autoscroll; we use it to pan.
ui.scroll.addEventListener("auxclick", (e) => e.button === 1 && e.preventDefault());

// The wheel over the drawing zooms around the cursor, as does a pinch on a trackpad. Moving about is
// the Pan tool, Space or the middle button. A pinch arrives as small Ctrl+wheel steps, so it gets a
// stronger pull than a wheel notch, which is about 100 at once.
ui.scroll.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const pull = e.ctrlKey || e.metaKey ? 0.01 : 0.0025;
    setZoom(state.zoom * Math.exp(-Math.max(-100, Math.min(100, dy)) * pull), { x: e.clientX, y: e.clientY });
  },
  { passive: false },
);

// Double-click zooms in on a spot when panning (with the pin tool a click is a note).
ui.scroll.addEventListener("dblclick", (e) => {
  if (!panning()) return;
  setZoom(e.shiftKey ? state.zoom / 2 : state.zoom * 2, { x: e.clientX, y: e.clientY });
});

/** @param {EventTarget|null} t */
const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

document.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
    // In a text box these undo and redo typing, unless there is none: then they act on the pin itself.
    const box = e.target;
    if (isTyping(box) && !(box instanceof HTMLTextAreaElement && box.value === "")) return;
    e.preventDefault();
    stepBack(key === "y" || e.shiftKey ? "redo" : "undo");
    return;
  }
  if (isTyping(e.target) || e.altKey) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === "Enter") {
    e.preventDefault();
    trySend();
    return;
  }
  if (e.key === " " && !mod) {
    e.preventDefault(); // no page scroll, no button press
    if (!state.spaceHeld) {
      state.spaceHeld = true;
      updateCursor();
    }
    return;
  }
  if (!mod && (e.key === "Delete" || e.key === "Backspace")) {
    if (!state.selected) return;
    deleteSelected();
  } else if (e.key === "Escape") {
    if (state.moving) cancelMove();
    else if (state.selected) selectNote(null, "note");
    else return;
  } else if (e.key === "+" || e.key === "=") setZoom(state.zoom * 1.5);
  else if (e.key === "-" || e.key === "_") setZoom(state.zoom / 1.5);
  else if (e.key === "0") setZoom(1);
  else if (!mod && (e.key === "h" || e.key === "H")) setTool("hand");
  else if (!mod && (e.key === "a" || e.key === "A")) setHideMarks(!state.hideMarks);
  else if (!mod && (e.key === "p" || e.key === "P" || e.key === "v" || e.key === "V")) setTool("pin");
  else return;
  e.preventDefault(); // Ctrl/⌘ + − / = / 0 zoom the drawing, not the whole page
});

const releaseSpace = () => {
  if (!state.spaceHeld) return;
  state.spaceHeld = false;
  updateCursor();
};
document.addEventListener("keyup", (e) => e.key === " " && releaseSpace());
window.addEventListener("blur", releaseSpace);

// ---------- wiring ----------

ui.toolPin.addEventListener("click", () => setTool("pin"));
ui.toolHand.addEventListener("click", () => setTool("hand"));
ui.toolMarks.addEventListener("click", () => setHideMarks(!state.hideMarks));
ui.undo.addEventListener("click", () => stepBack("undo"));
ui.redo.addEventListener("click", () => stepBack("redo"));
ui.zoomIn.addEventListener("click", () => setZoom(state.zoom * 1.5));
ui.zoomOut.addEventListener("click", () => setZoom(state.zoom / 1.5));
ui.zoomFit.addEventListener("click", () => setZoom(1));
ui.send.addEventListener("click", () => sendNotes().catch(() => {}));
// The report shows what is on screen: the current drawing with every note, or the chosen round as sent.
// The link is set as it is used, after pending saves, so the report never misses the last words typed.
ui.report.addEventListener("click", (e) => {
  e.preventDefault();
  const q = settingsQuery();
  if (state.mode !== "now") q.set("round", String(state.mode));
  const href = `/api/designs${designPath()}/report${q.size ? `?${q}` : ""}`;
  const tab = window.open("", "_blank");
  flushSaves()
    .then(() => Promise.allSettled([...inFlight]))
    .catch(() => {})
    .then(() => {
      if (tab) tab.location.href = href;
      else location.href = href;
    });
});

ui.copyCheck.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("check feedback");
    ui.copyCheck.textContent = "Copied";
  } catch {
    ui.copyCheck.textContent = "Copy failed";
  }
});
ui.designPick.addEventListener("change", () => {
  state.design = ui.designPick.value;
  try {
    localStorage.setItem(STORE_KEY, state.design);
  } catch {}
  loadDesign().catch(() => {});
});
new ResizeObserver(() => layout()).observe(ui.scroll);

export async function loadDesign() {
  steps.undo.length = 0;
  steps.redo.length = 0;
  updateHistoryButtons();
  state.mode = "now";
  modeAsks++; // a round asked for on the design before is no longer wanted
  state.selected = null;
  state.zoom = 1;
  cancelMove();
  dropRoundSheets();
  reopening.clear();
  reopenText.clear();
  sentMessage = "";
  ui.designName.textContent = state.design;
  document.title = `${state.design} review`;
  // Stamp first: anything that changes after it is picked up by the next poll.
  const design = state.design;
  try {
    const stampNow = await api(`${designPath()}/stamp`);
    const [svg, fb] = await Promise.all([api(`${designPath()}/drawing.svg`), api(`${designPath()}/feedback`)]);
    if (design !== state.design) return; // the user picked another design meanwhile
    lastStamp = { design, ...stampNow };
    state.loadFailed = false;
    state.feedback = fb;
    showDrawing(svg);
    renderAll();
    listen();
  } catch {
    if (design !== state.design) return;
    // Show nothing of the previous design; the status line keeps the error and the poll retries.
    state.loadFailed = true;
    state.svg = null;
    state.pinnable = false;
    state.feedback = { version: 2, rounds: [], notes: [] };
    ui.sheet.replaceChildren();
    ui.rounds.replaceChildren();
    ui.notes.replaceChildren();
    setMatMessage(`Couldn't load ${design}. The page retries every 2 seconds.`);
    updateSend();
  }
}

/** Fill the design picker from the folder as it is now, so a design added since shows up. */
async function loadDesigns() {
  /** @type {string[]} */
  const designs = await api("", undefined, { keepStatus: true });
  if (designs.join("\n") === state.designs.join("\n")) return;
  state.designs = designs;
  ui.designPick.replaceChildren(
    ...designs.map((s) => {
      const o = document.createElement("option");
      o.value = o.textContent = s;
      return o;
    }),
  );
  if (designs.includes(state.design)) ui.designPick.value = state.design;
}
ui.designPick.addEventListener("pointerdown", () => loadDesigns().catch(() => {}));
ui.designPick.addEventListener("focus", () => loadDesigns().catch(() => {}));

async function init() {
  initSettings();
  await loadDesigns();
  if (!state.designs.length) {
    setMatMessage("No designs here yet. Add a folder with a drawing in it (SVG, PNG, JPEG, WebP or PDF).");
    return;
  }
  let saved = null;
  try {
    saved = localStorage.getItem(STORE_KEY);
  } catch {}
  // A link back from a report names its design; otherwise the one last looked at.
  const asked = new URLSearchParams(location.search).get("design");
  const pick = [asked, saved].find((s) => s && state.designs.includes(s));
  state.design = pick ?? state.designs[0];
  if (asked) history.replaceState(null, "", location.pathname);
  ui.designPick.value = state.design;
  await loadDesign();
}

init()
  .catch(() => {})
  .finally(() => setTimeout(poll, 2000));
