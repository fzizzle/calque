import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { annotationCollection, ExportError, exportedNotes, writeExport, type ExportSheet } from "../src/export";
import type { FeedbackFile } from "../src/feedback";
import { DRAWING, feedback, now, snapshot } from "./export-fixture";
import { buildReport, REPORT_CSP } from "../src/report";
import { png } from "./helpers";

const make = (over: Partial<Parameters<typeof annotationCollection>[0]> = {}) =>
  annotationCollection({ design: "a", version: "1.2.3", feedback, now, snapshot, ...over });
type Obj = Record<string, any>;
const items = (c: Obj): Obj[] => c.first.items;

describe("exportedNotes", () => {
  it("leaves out drafts, and keeps to a round when given", () => {
    expect(exportedNotes(feedback).map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(exportedNotes(feedback, 2).map((n) => n.id)).toEqual(["n2"]);
  });
});

describe("annotationCollection", () => {
  it("is a collection of the notes and their replies", () => {
    const c = make();
    expect(c["@context"]).toEqual(["http://www.w3.org/ns/anno.jsonld", { calque: "https://github.com/fzizzle/calque#" }]);
    expect(c.type).toBe("AnnotationCollection");
    expect(c.id).toBe("urn:calque:a");
    expect(c.label).toBe("a notes");
    expect(c.generator).toEqual({ type: "Software", name: "calque", homepage: "https://github.com/fzizzle/calque", "calque:version": "1.2.3" });
    expect(c.total).toBe(3);
    expect((c.first as Obj).type).toBe("AnnotationPage");
    expect(items(c).map((i) => i.id)).toEqual(["urn:calque:a:n1", "urn:calque:a:n1:1", "urn:calque:a:n2"]);
    expect(c).not.toHaveProperty("calque:round");
  });

  it("targets a point note on its round's snapshot and on the drawing now", () => {
    const n1 = items(make())[0];
    expect(n1.created).toBe("2026-11-13T10:00:00.000Z");
    expect(n1.target).toHaveLength(2);
    expect(n1.target[0].source).toBe("round-1.svg");
    expect(n1.target[0]["calque:point"]).toEqual([105, 90]);
    expect(n1.target[0]["calque:sheet"]).toBe("round 1");
    expect(n1.target[1].source).toBe("sketch.svg");
    expect(n1.target[1]["calque:point"]).toEqual([120, 110]);
    expect(n1.target[1]["calque:sheet"]).toBe("now");
    for (const t of n1.target) {
      expect(t.selector.type).toBe("SvgSelector");
      expect(t.selector.value).toContain("<rect");
    }
    expect(n1["calque:view"]).toBe("front");
    expect(n1["calque:kind"]).toBe("point");
    expect(n1["calque:at"]).toEqual([50, -100]);
  });

  it("gives the text and each image as the body", () => {
    const n1 = items(make())[0];
    expect(n1.body[0]).toMatchObject({ type: "TextualBody", value: "tips too long", format: "text/plain", purpose: "commenting" });
    expect(n1.body[1]).toMatchObject({ type: "Image", id: "images/n1-area.png", format: "image/png", "calque:areaShot": true });
    expect(n1.body[2]).toMatchObject({ id: "images/n1-1.png", "calque:areaShot": false });
  });

  it("follows a note with its replies", () => {
    const r = items(make())[1];
    expect(r).toMatchObject({ motivation: "replying", target: "urn:calque:a:n1", created: "2026-11-13T11:00:00.000Z", "calque:commit": "18666e5abcdef" });
    expect(r.creator).toEqual({ type: "Software", name: "Agent" });
    expect(r.body).toEqual({ type: "TextualBody", value: "Shortened the leaf.", format: "text/plain" });
  });

  it("puts a sheet box on the round's sheet only", () => {
    const n2 = items(make())[2];
    expect(n2.target).toHaveLength(1);
    expect(n2.target[0].source).toBe("round-2.svg");
    expect(n2.target[0].selector.value).toContain('x="10" y="20" width="20" height="20"');
  });

  it("keeps to one round", () => {
    const c = make({ round: 2 });
    expect(items(c).map((i) => i.id)).toEqual(["urn:calque:a:n2"]);
    expect(c["calque:round"]).toBe(2);
  });

  it("says which units each target's selector uses", () => {
    const sheet = (kind: ExportSheet["kind"]) => ({ now: { file: "sketch.x", kind, views: {} }, snapshot: (r: number) => ({ file: `r${r}.x`, kind, views: {} }) });
    for (const t of items(make())[0].target) expect(t["calque:units"]).toBe("svg user units");
    expect(items(make(sheet("image")))[2].target[0]["calque:units"]).toBe("px");
    expect(items(make(sheet("pdf")))[2].target[0]["calque:units"]).toBe("pt, top-left origin");
  });

  it("leaves a missing image out of the body", () => {
    const n1 = items(make({ hasImage: (rel) => rel !== "feedback/n1-1.png" }))[0];
    expect(n1.body.map((b: Obj) => b.id ?? b.type)).toEqual(["TextualBody", "images/n1-area.png"]);
  });

  it("selects on a PNG and a PDF", () => {
    const sheet = (kind: ExportSheet["kind"]) => ({ now: { file: "sketch.x", kind, views: {} }, snapshot: (r: number) => ({ file: `r${r}.x`, kind, views: {} }) });
    expect(items(make(sheet("image")))[2].target[0].selector).toEqual({
      type: "FragmentSelector",
      conformsTo: "http://www.w3.org/TR/media-frags/",
      value: "xywh=10,20,20,20",
    });
    expect(items(make(sheet("pdf")))[2].target[0].selector).toEqual({
      type: "FragmentSelector",
      conformsTo: "http://tools.ietf.org/rfc/rfc3778",
      value: "page=1&viewrect=10,20,20,20",
    });
  });

  it("falls back to the drawing now when there is no snapshot", () => {
    const [n1, , n2] = items(make({ snapshot: () => null }));
    expect(n1.target).toHaveLength(1);
    expect(n1.target[0].source).toBe("sketch.svg");
    expect(n1.target[0]["calque:point"]).toEqual([120, 110]);
    expect(n2.target).toHaveLength(1);
    expect(n2.target[0].source).toBe("sketch.svg");
    expect(n2.target[0].selector.value).toContain('x="10" y="20" width="20" height="20"');
  });
});

describe("buildReport only", () => {
  it("reports just the notes it is given", () => {
    const root = mkdtempSync(join(tmpdir(), "calque-export-"));
    try {
      mkdirSync(join(root, "feedback"), { recursive: true });
      writeFileSync(join(root, "sketch.svg"), DRAWING);
      writeFileSync(join(root, "feedback.json"), JSON.stringify(feedback));
      const html = buildReport(root, "a", { now: "2026-11-14T12:00:00.000Z", only: (n) => n.status !== "draft" });
      expect(html).not.toContain("secret");
      expect(html).toContain("tips too long");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

const NOW = "2026-11-14T12:00:00.000Z";

/** A temp design `a` and an empty temp folder to export into; `fn` gets both. */
function withDesign(fn: (design: string, out: string) => void, opts: { ext?: "svg" | "png"; fb?: FeedbackFile } = {}): void {
  const root = mkdtempSync(join(tmpdir(), "calque-export-"));
  try {
    const design = join(root, "a");
    mkdirSync(join(design, "feedback"), { recursive: true });
    const ext = opts.ext ?? "svg";
    const body = ext === "svg" ? Buffer.from(DRAWING + "<script>alert(1)</script>") : png(40, 30);
    const fb = opts.fb ?? feedback;
    writeFileSync(join(design, `sketch.${ext}`), body);
    for (const n of [1, 2]) writeFileSync(join(design, "feedback", `round-${n}.${ext}`), body);
    writeFileSync(join(design, "feedback", "n1-area.png"), png(5, 5));
    writeFileSync(join(design, "feedback", "n1-1.png"), png(6, 6));
    writeFileSync(join(design, "feedback.json"), JSON.stringify(fb));
    fn(design, join(root, "out"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const opts = { now: NOW, version: "1.2.3" };

describe("writeExport", () => {
  it("writes the drawings, the images, the report and the annotations", () => {
    withDesign((d, out) => {
      writeExport(d, "a", out, opts);
      expect(readdirSync(out).sort()).toEqual(["annotations.json", "images", "report.html", "round-1.svg", "round-2.svg", "sketch.svg"]);
      expect(readdirSync(join(out, "images")).sort()).toEqual(["n1-1.png", "n1-area.png"]);
      expect(readFileSync(join(out, "images", "n1-1.png"))).toEqual(readFileSync(join(d, "feedback", "n1-1.png")));
      for (const f of readdirSync(out).filter((f) => f.endsWith(".svg"))) expect(readFileSync(join(out, f), "utf8")).not.toContain("<script");
      expect(JSON.parse(readFileSync(join(out, "annotations.json"), "utf8")).first.items).toHaveLength(3);
      const html = readFileSync(join(out, "report.html"), "utf8");
      expect(html).toContain(REPORT_CSP);
      expect(html).not.toContain("secret draft");
    });
  });

  it("keeps to one round's snapshot with --round, and still includes the current drawing", () => {
    withDesign((d, out) => {
      writeExport(d, "a", out, { ...opts, round: 1 });
      expect(existsSync(join(out, "sketch.svg"))).toBe(true);
      expect(existsSync(join(out, "round-1.svg"))).toBe(true);
      expect(existsSync(join(out, "round-2.svg"))).toBe(false);
    });
  });

  it("rewrites an earlier export", () => {
    withDesign((d, out) => {
      writeExport(d, "a", out, opts);
      writeFileSync(join(out, "stale.txt"), "x");
      writeExport(d, "a", out, opts);
      expect(existsSync(join(out, "stale.txt"))).toBe(false);
      expect(existsSync(join(out, "report.html"))).toBe(true);
    });
  });

  it("touches nothing in a folder whose annotations.json isn't calque's", () => {
    for (const foreign of ["{}", "not json", JSON.stringify({ type: "AnnotationCollection", generator: { name: "annotorious" } }), JSON.stringify({ images: [], annotations: [] })]) {
      withDesign((d, out) => {
        mkdirSync(out);
        writeFileSync(join(out, "annotations.json"), foreign);
        writeFileSync(join(out, "image-001.jpg"), "x");
        expect(() => writeExport(d, "a", out, opts)).toThrow("isn't empty and isn't an earlier export");
        expect(readdirSync(out).sort()).toEqual(["annotations.json", "image-001.jpg"]);
        expect(readFileSync(join(out, "annotations.json"), "utf8")).toBe(foreign);
      });
    }
  });

  it("touches nothing in a folder that isn't an earlier export", () => {
    withDesign((d, out) => {
      mkdirSync(out);
      writeFileSync(join(out, "keep.txt"), "x");
      expect(() => writeExport(d, "a", out, opts)).toThrow(ExportError);
      expect(readdirSync(out)).toEqual(["keep.txt"]);
    });
  });

  it("warns about a missing snapshot and points the note at the current drawing", () => {
    withDesign((d, out) => {
      rmSync(join(d, "feedback", "round-1.svg"));
      const { warnings } = writeExport(d, "a", out, opts);
      expect(warnings).toContain("Round 1's drawing is missing; its notes point at the current drawing.");
      const n1 = JSON.parse(readFileSync(join(out, "annotations.json"), "utf8")).first.items.find((i: any) => i.id === "urn:calque:a:n1");
      expect(n1.target).toHaveLength(1);
      expect(n1.target[0].source).toBe("sketch.svg");
    });
  });

  it("warns about a missing image and leaves it out of the annotations", () => {
    withDesign((d, out) => {
      rmSync(join(d, "feedback", "n1-1.png"));
      expect(writeExport(d, "a", out, opts).warnings).toContain("Image missing: feedback/n1-1.png");
      const n1 = JSON.parse(readFileSync(join(out, "annotations.json"), "utf8")).first.items.find((i: any) => i.id === "urn:calque:a:n1");
      expect(JSON.stringify(n1.body)).not.toContain("n1-1.png");
      expect(JSON.stringify(n1.body)).toContain("images/n1-area.png");
    });
  });

  it("says a round's drawing is missing when that round is asked for", () => {
    withDesign((d, out) => {
      rmSync(join(d, "feedback", "round-1.svg"));
      expect(() => writeExport(d, "a", out, { ...opts, round: 1 })).toThrow(new ExportError("Round 1's drawing is missing (feedback/round-1.svg). Export without --round to use the current drawing."));
      expect(existsSync(out)).toBe(false);
    });
  });

  it("doesn't follow a symlinked image out of the design", () => {
    withDesign((d, out) => {
      const secret = join(d, "..", "secret.png");
      writeFileSync(secret, Buffer.concat([png(2, 2), Buffer.from("SECRET-BYTES")]));
      rmSync(join(d, "feedback", "n1-1.png"));
      symlinkSync(secret, join(d, "feedback", "n1-1.png"));
      expect(writeExport(d, "a", out, opts).warnings).toContain("Image missing: feedback/n1-1.png");
      expect(existsSync(join(out, "images", "n1-1.png"))).toBe(false);
      const b64 = readFileSync(secret).toString("base64");
      expect(readFileSync(join(out, "report.html"), "utf8")).not.toContain(b64.slice(0, 40));
    });
  });

  it("copies a PNG drawing as it is and selects with xywh", () => {
    const fb: FeedbackFile = { ...feedback, rounds: feedback.rounds.map((r) => ({ ...r, sketchSnapshot: r.sketchSnapshot.replace(".svg", ".png") })) };
    withDesign(
      (d, out) => {
        writeExport(d, "a", out, opts);
        expect(readFileSync(join(out, "sketch.png"))).toEqual(readFileSync(join(d, "sketch.png")));
        const n2 = JSON.parse(readFileSync(join(out, "annotations.json"), "utf8")).first.items.find((i: any) => i.id === "urn:calque:a:n2");
        expect(n2.target[0].selector.type).toBe("FragmentSelector");
        expect(n2.target[0].selector.value).toContain("xywh=");
      },
      { ext: "png", fb },
    );
  });

  it("never removes a folder that holds the design, even one with an annotations.json", () => {
    withDesign((d) => {
      writeFileSync(join(d, "annotations.json"), "{}");
      expect(() => writeExport(d, "a", d, opts)).toThrow(ExportError);
      expect(() => writeExport(d, "a", join(d, ".."), opts)).toThrow(ExportError);
      expect(existsSync(join(d, "sketch.svg"))).toBe(true);
      expect(existsSync(join(d, "feedback.json"))).toBe(true);
    });
  });

  it("knows a folder holds the design through a symlink, or when the design's name starts with ..", () => {
    withDesign((d, out) => {
      writeExport(d, "a", out, opts);
      const link = join(d, "..", "link");
      symlinkSync(join(d, ".."), link);
      expect(() => writeExport(d, "a", link, opts)).toThrow("is or holds the design folder");
      expect(existsSync(join(d, "sketch.svg"))).toBe(true);
    });
    withDesign((d, out) => {
      // A design called "..a" inside the --out folder, which already holds an earlier export.
      writeExport(d, "a", out, opts);
      const dotted = join(out, "..a");
      mkdirSync(join(dotted, "feedback"), { recursive: true });
      for (const f of ["sketch.svg", "feedback.json", "feedback/round-1.svg", "feedback/round-2.svg"]) writeFileSync(join(dotted, f), readFileSync(join(d, f)));
      expect(() => writeExport(dotted, "..a", out, opts)).toThrow("is or holds the design folder");
      expect(existsSync(join(dotted, "sketch.svg"))).toBe(true);
    });
  });

  it("refuses an --out that is a file", () => {
    withDesign((d, out) => {
      writeFileSync(out, "x");
      expect(() => writeExport(d, "a", out, opts)).toThrow(ExportError);
      expect(readFileSync(out, "utf8")).toBe("x");
    });
  });

  it("refuses a design with no sent notes", () => {
    const fb: FeedbackFile = { ...feedback, notes: feedback.notes.filter((n) => n.status === "draft") };
    withDesign((d, out) => {
      expect(() => writeExport(d, "a", out, opts)).toThrow(/Nothing to export for a: no sent notes\./);
      expect(() => writeExport(d, "a", out, { ...opts, round: 3 })).toThrow(/no sent notes in round 3/);
    }, { fb });
  });
});
