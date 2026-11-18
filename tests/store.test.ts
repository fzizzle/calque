import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addNote, emptyFeedback } from "../src/feedback";
import {
  CorruptFeedbackError,
  feedbackFilePath,
  listDesigns,
  readFeedback,
  resolveDesign,
  saveImage,
  snapshotDrawing,
  stamp,
  updateFeedback,
} from "../src/store";

let root: string;
let designDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "review-store-"));
  designDir = join(root, "a");
  mkdirSync(designDir);
  writeFileSync(join(designDir, "sketch.svg"), "<svg>a</svg>");
  mkdirSync(join(root, "b"));
  writeFileSync(join(root, "b", "sketch.svg"), "<svg>b</svg>");
  mkdirSync(join(root, "no-drawing"));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

describe("review store", () => {
  it("listDesigns skips folders without sketch.svg", () => {
    expect(listDesigns(root)).toEqual(["a", "b"]);
  });

  it("resolveDesign rejects traversal", () => {
    expect(resolveDesign(root, "a")).toBe(designDir);
    for (const bad of ["..", "../x", "a/b", "%2e%2e", "no-drawing", "zzz", ""]) {
      expect(resolveDesign(root, bad)).toBeNull();
    }
  });

  it("readFeedback returns empty for a missing file", () => {
    expect(readFeedback(designDir)).toEqual(emptyFeedback());
  });

  it("readFeedback throws on invalid file, never rewrites it", () => {
    const p = join(designDir, "feedback.json");
    const bytes = '{"version":1,"notes":"x"}';
    writeFileSync(p, bytes);
    expect(() => readFeedback(designDir)).toThrow(CorruptFeedbackError);
    expect(() => updateFeedback(designDir, (f) => f)).toThrow(CorruptFeedbackError);
    writeFileSync(join(designDir, "x"), "");
    expect(readFileSync(p, "utf8")).toBe(bytes);
  });

  it("readFeedback throws CorruptFeedbackError on broken JSON", () => {
    writeFileSync(join(designDir, "feedback.json"), "{");
    expect(() => readFeedback(designDir)).toThrow(CorruptFeedbackError);
  });

  it("updateFeedback writes atomically", () => {
    const out = updateFeedback(designDir, (f) => addNote(f, { target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "hi" }).file);
    expect(out.notes).toHaveLength(1);
    expect(readdirSync(designDir).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    expect(readFeedback(designDir).notes[0].text).toBe("hi");
    expect(readFileSync(join(designDir, "feedback.json"), "utf8").endsWith("\n")).toBe(true);
  });

  it("snapshotDrawing copies the current drawing", () => {
    expect(snapshotDrawing(designDir, 2)).toBe("feedback/round-2.svg");
    expect(readFileSync(join(designDir, "feedback", "round-2.svg"), "utf8")).toBe("<svg>a</svg>");
  });

  it("saveImage numbers per note", () => {
    expect(saveImage(designDir, "n1", PNG, "image/png")).toBe("feedback/n1-1.png");
    expect(saveImage(designDir, "n1", PNG, "image/png")).toBe("feedback/n1-2.png");
    expect(saveImage(designDir, "n2", PNG, "image/jpeg")).toBe("feedback/n2-1.jpg");
    expect(existsSync(join(designDir, "feedback", "n1-2.png"))).toBe(true);
  });

  it("stamp gives mtimes, 0 when missing", () => {
    const s = stamp(designDir);
    expect(s.drawing).toBeGreaterThan(0);
    expect(s.feedback).toBe(0);
  });

  it("feedbackFilePath refuses paths outside feedback/", () => {
    snapshotDrawing(designDir, 1);
    expect(feedbackFilePath(designDir, "feedback/round-1.svg")).toBe(join(designDir, "feedback", "round-1.svg"));
    for (const bad of ["../spec.json", "feedback/../spec.json", "feedback/missing.png", "sketch.svg", "feedback/"]) {
      expect(feedbackFilePath(designDir, bad)).toBeNull();
    }
  });

  it("feedbackFilePath refuses a symlink, and a feedback/ that is one", () => {
    writeFileSync(join(root, "secret.txt"), "secret");
    mkdirSync(join(designDir, "feedback"));
    writeFileSync(join(designDir, "feedback", "real.png"), PNG);
    symlinkSync(join(root, "secret.txt"), join(designDir, "feedback", "n1-1.png"));
    symlinkSync(join(designDir, "feedback", "real.png"), join(designDir, "feedback", "n1-2.png"));
    expect(feedbackFilePath(designDir, "feedback/real.png")).toBe(join(designDir, "feedback", "real.png"));
    expect(feedbackFilePath(designDir, "feedback/n1-1.png")).toBeNull();
    expect(feedbackFilePath(designDir, "feedback/n1-2.png")).toBeNull();
    // A whole feedback/ pointing elsewhere.
    mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere", "n1-1.png"), PNG);
    symlinkSync(join(root, "elsewhere"), join(root, "b", "feedback"));
    expect(feedbackFilePath(join(root, "b"), "feedback/n1-1.png")).toBeNull();
  });

  it("feedbackFilePath works through a symlinked design folder", () => {
    mkdirSync(join(designDir, "feedback"));
    writeFileSync(join(designDir, "feedback", "real.png"), PNG);
    symlinkSync(designDir, join(root, "linked"));
    expect(feedbackFilePath(join(root, "linked"), "feedback/real.png")).toBe(join(root, "linked", "feedback", "real.png"));
  });

  it("updateFeedback leaves no temp or lock file behind, even when the change throws", () => {
    updateFeedback(designDir, (f) => addNote(f, { target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "a" }).file);
    expect(() =>
      updateFeedback(designDir, () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(readdirSync(designDir).sort()).toEqual(["feedback.json", "sketch.svg"]);
  });

  it("updateFeedback waits for another writer's lock, and takes over a stale one", () => {
    const lock = join(designDir, "feedback.json.lock");
    writeFileSync(lock, "");
    expect(() => updateFeedback(designDir, (f) => f)).toThrow(/held by another process/);
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    expect(updateFeedback(designDir, (f) => f)).toEqual(emptyFeedback());
    expect(existsSync(lock)).toBe(false);
  });
});
