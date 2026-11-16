// @ts-check
// Pure helpers for the review page: matrices, part picking, rects and labels. No DOM access, so the
// tests import this file directly.

/** @typedef {{a:number,b:number,c:number,d:number,e:number,f:number}} Matrix */
/** @typedef {{x:number,y:number}} Pt */
/** @typedef {[number, number, number, number]} Rect */
/** `front` and `back` are a garment's views; `sheet` is a drawing with no views, in the sheet's own units. @typedef {"front"|"back"|"sheet"} ViewId */
/** @typedef {{ classes: string[], viewId: ViewId|null, fillOnly: boolean }} StackEntry */
/**
 * @typedef {{ kind: "point", view: ViewId, parts: string[], at: [number, number], sheetAt: [number, number], size?: [number, number] }
 *         | { kind: "box", view: ViewId, parts: string[], box: Rect, sheetBox: Rect }} Target
 */

/** @param {Matrix} m @param {Pt} p @returns {Pt} */
export function apply(m, p) {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

/** @param {Matrix} m @returns {Matrix} */
export function invert(m) {
  const det = m.a * m.d - m.b * m.c;
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}

/** m1 · m2 (m2 applies first), as DOMMatrix.multiply. @param {Matrix} m1 @param {Matrix} m2 @returns {Matrix} */
export function multiply(m1, m2) {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

/**
 * Garment mm inside a view → sheet mm, given the view group's and the root SVG's screen CTMs.
 * @param {Matrix} viewCTM @param {Matrix} rootCTM @param {Pt} p @returns {Pt}
 */
export function localToSheet(viewCTM, rootCTM, p) {
  return apply(multiply(invert(rootCTM), viewCTM), p);
}

/**
 * Where a note's target sits on the shown sheet, in sheet mm. With the view group's and root's
 * CTMs it is placed from garment mm, so it stays on the garment whatever the sheet's scale or
 * layout; without a view (a sheet that didn't render) it falls back to the recorded sheet position.
 * @param {Target} target @param {Matrix|null} viewCTM @param {Matrix|null} rootCTM
 * @returns {{ tip?: Pt, rect?: Rect }}
 */
export function placeTarget(target, viewCTM, rootCTM) {
  if (!viewCTM || !rootCTM) {
    if (target.kind === "point") return { tip: { x: target.sheetAt[0], y: target.sheetAt[1] } };
    return { rect: target.sheetBox };
  }
  if (target.kind === "point") return { tip: localToSheet(viewCTM, rootCTM, { x: target.at[0], y: target.at[1] }) };
  const p1 = localToSheet(viewCTM, rootCTM, { x: target.box[0], y: target.box[1] });
  const p2 = localToSheet(viewCTM, rootCTM, { x: target.box[2], y: target.box[3] });
  return { rect: normRect(p1, p2) };
}

const SKIP = new Set(["", "view", "view-label"]);

/**
 * The part under the pointer. `stack` is topmost first. Prefers a stroked element; falls back to
 * the topmost fill (a click inside the body hits only its fill). Null when nothing is in a view.
 * @param {StackEntry[]} stack @returns {{ view: ViewId, parts: string[] } | null}
 */
export function pickPart(stack) {
  const inView = stack.filter((s) => s.viewId);
  const hit = inView.find((s) => !s.fillOnly && !s.classes[0]?.endsWith("-fill")) ?? inView[0];
  if (!hit || !hit.viewId) return null;
  /** @type {string[]} */
  const parts = [];
  for (const raw of hit.classes) {
    const c = raw.trim().replace(/-fill$/, "");
    if (!SKIP.has(c) && !parts.includes(c)) parts.push(c);
  }
  return { view: hit.viewId, parts };
}

/** @param {Pt} p1 @param {Pt} p2 @returns {Rect} */
export function normRect(p1, p2) {
  return [Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.max(p1.x, p2.x), Math.max(p1.y, p2.y)];
}

/** @param {Rect} r1 @param {Rect} r2 */
export function intersects(r1, r2) {
  return r1[0] <= r2[2] && r2[0] <= r1[2] && r1[1] <= r2[3] && r2[1] <= r1[3];
}

const KIND_WORDS = new Set(["outline", "seam", "stitch", "edge", "rib-hatch"]);
/** @param {string} s */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Leaf outline, front view" | "Area on the back view" | "Area on the drawing". @param {Target} target */
export function partLabel(target) {
  const onSheet = target.view === "sheet";
  if (target.kind === "box") return onSheet ? "Area on the drawing" : `Area on the ${target.view} view`;
  const first = target.parts[0];
  if (!first) return onSheet ? "Point on the drawing" : cap(`${target.view} view`);
  const words = first.split(/\s+/);
  if (KIND_WORDS.has(words[0]) && words.length > 1) words.push(/** @type {string} */ (words.shift()));
  const part = cap(words.join(" ").replace(/[-_#]/g, " ").trim());
  return onSheet ? part : `${part}, ${target.view} view`;
}

/** @param {number} v */
const mm = (v) => `${Math.round(Math.abs(v))} mm`;

/** @param {number} x @param {number} y garment mm: x from centre front, y down from the HPS line */
function spot(x, y) {
  const across = Math.abs(x) < 1 ? "on centre" : `${mm(x)} ${x < 0 ? "left" : "right"} of centre`;
  const down = Math.abs(y) < 1 ? "level with HPS" : `${mm(y)} ${y < 0 ? "above" : "below"} HPS`;
  return `${across}, ${down}`;
}

/**
 * Where a note sits, in garment mm as seen on the drawing ("left" is the drawing's left).
 * @param {Target} target @returns {string}
 */
export function locationLabel(target) {
  if (target.view === "sheet") {
    // No garment to measure from: the position on the sheet, in the sheet's own units.
    /** @param {number} v */
    const u = (v) => String(Math.round(v));
    if (target.kind === "point") return `at ${u(target.at[0])}, ${u(target.at[1])}`;
    const [a, b, c, d] = target.box;
    return `${u(c - a)} × ${u(d - b)} at ${u((a + c) / 2)}, ${u((b + d) / 2)}`;
  }
  if (target.kind === "point") return spot(target.at[0], target.at[1]);
  const [x1, y1, x2, y2] = target.box;
  return `${mm(x2 - x1)} × ${mm(y2 - y1)} around ${spot((x1 + x2) / 2, (y1 + y2) / 2)}`;
}

/** The area a plain click captures, in sheet units (mm on the sheet): about 160 × 115 garment mm at 1:5.8. */
export const CLICK_AREA = /** @type {const} */ ([28, 20]);

/**
 * The click area for a sheet of a given width at a zoom, in its units: the same share of the sheet as
 * 28 × 20 is of an A3 sheet in mm, shrunk as you zoom in so it stays the same size on screen.
 * Undefined for an A3 sheet at zoom 1, so its notes stay as they always were.
 * @param {number} sheetWidth @param {number} [zoom] @returns {[number, number]|undefined}
 */
export function clickSize(sheetWidth, zoom = 1) {
  const z = Math.max(1, zoom);
  if (!(sheetWidth > 0) || (z === 1 && Math.abs(sheetWidth - 420) < 0.5)) return undefined;
  const k = sheetWidth / 420 / z;
  return [Math.round(CLICK_AREA[0] * k * 100) / 100, Math.round(CLICK_AREA[1] * k * 100) / 100];
}

/**
 * The click area centred on a sheet point.
 * @param {number} x @param {number} y @param {readonly [number, number]} [size] @returns {Rect}
 */
export function clickRect(x, y, size = CLICK_AREA) {
  const [w, h] = size;
  return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
}

/**
 * A placed note's area on the shown sheet: the click area round its point, or its box.
 * @param {Target} target @param {{ tip?: Pt, rect?: Rect }} placed @returns {Rect}
 */
export function placedRect(target, placed) {
  if (placed.rect) return placed.rect;
  const tip = /** @type {Pt} */ (placed.tip);
  return clickRect(tip.x, tip.y, target.kind === "point" ? target.size : undefined);
}

/** A note's area on the sheet as x1, y1, x2, y2: the click area for a point, the drawn box otherwise. @param {Target} target @returns {Rect} */
export function noteRect(target) {
  return target.kind === "point" ? clickRect(target.sheetAt[0], target.sheetAt[1], target.size) : target.sheetBox;
}

/**
 * The sheet region a note's screenshot and thumbnail show: its area plus a 10% margin, never smaller
 * than `min` sheet units across.
 * @param {Target} target @param {readonly [number, number]} [min] @returns {Rect} x, y, width, height
 */
export function shotRegion(target, min = [8, 8]) {
  const [x1, y1, x2, y2] = noteRect(target);
  const w = Math.max(min[0], (x2 - x1) * 1.2);
  const h = Math.max(min[1], (y2 - y1) * 1.2);
  return [(x1 + x2) / 2 - w / 2, (y1 + y2) / 2 - h / 2, w, h];
}
