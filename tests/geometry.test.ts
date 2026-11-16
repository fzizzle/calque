import { describe, expect, it } from "vitest";
import type { Rect, Target } from "../src/page/geometry.js";
import {
  apply,
  intersects,
  invert,
  localToSheet,
  locationLabel,
  multiply,
  normRect,
  partLabel,
  pickPart,
  placeTarget,
  clickRect,
  shotRegion,
} from "../src/page/geometry.js";

const T = { a: 0.14657, b: 0, c: 0, d: 0.14657, e: 106.5, f: 117.8 };
const close = (p: { x: number; y: number }, q: { x: number; y: number }) => {
  expect(p.x).toBeCloseTo(q.x, 9);
  expect(p.y).toBeCloseTo(q.y, 9);
};

describe("review page geometry", () => {
  it("invert∘apply round-trips", () => {
    const p = { x: 41.2, y: -118 };
    close(apply(invert(T), apply(T, p)), p);
    close(apply(multiply(T, invert(T)), p), p);
  });

  it("multiply composes left then right like DOMMatrix", () => {
    const scale = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
    const move = { a: 1, b: 0, c: 0, d: 1, e: 10, f: 0 };
    // multiply(move, scale) applies scale first, then move.
    close(apply(multiply(move, scale), { x: 1, y: 1 }), { x: 12, y: 2 });
  });

  it("local→sheet uses the current view matrix", () => {
    const root = { a: 3, b: 0, c: 0, d: 3, e: 20, f: 40 }; // sheet mm → screen px
    const landscape = multiply(root, T); // view garment mm → screen
    const portrait = multiply(root, { a: 0.2128, b: 0, c: 0, d: 0.2128, e: 148.5, f: 60 });
    const p = { x: 41.2, y: -118 };
    const a = localToSheet(landscape, root, p);
    const b = localToSheet(portrait, root, p);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(1);
    close(a, apply(T, p));
    close(apply(invert(landscape), apply(root, a)), p);
    close(apply(invert(portrait), apply(root, b)), p);
  });

  it("placeTarget uses garment mm when the sheet has the view", () => {
    const root = { a: 3, b: 0, c: 0, d: 3, e: 20, f: 40 };
    const view = multiply(root, T);
    const pt = { kind: "point" as const, view: "front" as const, parts: [], at: [41.2, -118] as [number, number], sheetAt: [1, 2] as [number, number] };
    const placed = placeTarget(pt, view, root);
    close(placed.tip!, apply(T, { x: 41.2, y: -118 }));
    const box = { kind: "box" as const, view: "back" as const, parts: [], box: [0, 0, 10, 20] as [number, number, number, number], sheetBox: [5, 5, 6, 6] as [number, number, number, number] };
    const r = placeTarget(box, view, root).rect!;
    expect(r[0]).toBeCloseTo(T.e, 9);
    expect(r[3]).toBeCloseTo(T.f + 20 * T.d, 9);
  });

  it("placeTarget falls back to the recorded sheet position without a view", () => {
    const pt = { kind: "point" as const, view: "front" as const, parts: [], at: [41.2, -118] as [number, number], sheetAt: [1, 2] as [number, number] };
    expect(placeTarget(pt, null, null).tip).toEqual({ x: 1, y: 2 });
    const box = { kind: "box" as const, view: "back" as const, parts: [], box: [0, 0, 10, 20] as [number, number, number, number], sheetBox: [5, 5, 6, 6] as [number, number, number, number] };
    expect(placeTarget(box, null, null).rect).toEqual([5, 5, 6, 6]);
  });

  it("pickPart skips fills", () => {
    const stack = [
      { classes: ["leaf-fill", "collar leaf"], viewId: "front" as const, fillOnly: true },
      { classes: ["outline leaf", "collar leaf"], viewId: "front" as const, fillOnly: false },
    ];
    expect(pickPart(stack)).toEqual({ view: "front", parts: ["outline leaf", "collar leaf"] });
  });

  it("pickPart falls back to the topmost fill, minus -fill", () => {
    const stack = [
      { classes: ["sleeve-fill", "sleeve"], viewId: "back" as const, fillOnly: true },
      { classes: ["body"], viewId: "back" as const, fillOnly: true },
    ];
    expect(pickPart(stack)).toEqual({ view: "back", parts: ["sleeve"] });
  });

  it("pickPart returns null outside a view", () => {
    expect(pickPart([{ classes: ["title-block"], viewId: null, fillOnly: false }])).toBeNull();
    expect(pickPart([])).toBeNull();
  });

  it("pickPart ignores view groups and empty classes", () => {
    expect(pickPart([{ classes: ["", "view"], viewId: "front" as const, fillOnly: false }])).toEqual({ view: "front", parts: [] });
  });

  it("normRect orders corners", () => {
    expect(normRect({ x: 5, y: 1 }, { x: 2, y: 4 })).toEqual([2, 1, 5, 4]);
  });

  it("intersects handles touching edges as overlap", () => {
    expect(intersects([0, 0, 1, 1], [1, 1, 2, 2])).toBe(true);
    expect(intersects([0, 0, 1, 1], [1.01, 0, 2, 1])).toBe(false);
    expect(intersects([0, 0, 10, 10], [2, 2, 3, 3])).toBe(true);
  });

  it("partLabel", () => {
    const pt = (parts: string[], view: "front" | "back" = "front") =>
      partLabel({ kind: "point", view, parts, at: [0, 0], sheetAt: [0, 0] });
    expect(pt(["outline leaf"])).toBe("Leaf outline, front view");
    expect(pt(["seam armhole"], "back")).toBe("Armhole seam, back view");
    expect(pt(["collar leaf"])).toBe("Collar leaf, front view");
    expect(pt(["rib-hatch stand"])).toBe("Stand rib hatch, front view");
    expect(pt(["stitch back-neck-tape"])).toBe("Back neck tape stitch, front view");
    expect(pt([])).toBe("Front view");
    expect(partLabel({ kind: "box", view: "back", parts: ["sleeve"], box: [0, 0, 1, 1], sheetBox: [0, 0, 1, 1] })).toBe("Area on the back view");
  });
});

describe("note location and thumbnail", () => {
  it("says where a point is from centre front and HPS", () => {
    const t = { kind: "point" as const, view: "front" as const, parts: [] as string[], at: [-96.99, -3.04] as [number, number], sheetAt: [92, 117] as [number, number] } satisfies Target;
    expect(locationLabel(t)).toBe("97 mm left of centre, 3 mm above HPS");
    expect(locationLabel({ ...t, at: [0.4, 210] })).toBe("on centre, 210 mm below HPS");
  });

  it("gives a box its size and middle", () => {
    const t = { kind: "box" as const, view: "back" as const, parts: [] as string[], box: [10, 100, 50, 130] as Rect, sheetBox: [0, 0, 1, 1] as Rect } satisfies Target;
    expect(locationLabel(t)).toBe("40 mm × 30 mm around 30 mm right of centre, 115 mm below HPS");
  });

  it("captures a fixed area around a click and the drawn box around a drag", () => {
    expect(clickRect(100, 50)).toEqual([86, 40, 114, 60]);
    const p = { kind: "point" as const, view: "front" as const, parts: [] as string[], at: [0, 0] as [number, number], sheetAt: [100, 50] as [number, number] };
    const [x, y, w, h] = shotRegion(p);
    expect([x + w / 2, y + h / 2]).toEqual([100, 50]);
    expect(w).toBeCloseTo(33.6);
    expect(h).toBeCloseTo(24);
    const b = { kind: "box" as const, view: "front" as const, parts: [] as string[], box: [0, 0, 1, 1] as Rect, sheetBox: [0, 0, 100, 2] as Rect };
    expect(shotRegion(b)).toEqual([-10, -3, 120, 8]);
    const fine = { ...p, size: [7, 5] as [number, number] };
    // 7 × 5 round (100, 50), plus the margin, but never under 8 a side
    const [fx, fy, fw, fh] = shotRegion(fine);
    expect([fx, fy, fw, fh].map((v) => Math.round(v * 10) / 10)).toEqual([95.8, 46, 8.4, 8]);
    expect(shotRegion(fine, [28, 20])).toEqual([86, 40, 28, 20]);
  });
});
