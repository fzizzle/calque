import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addNote, emptyFeedback } from "../src/feedback";
import {
  CorruptFeedbackError,
  feedbackFilePath,
  listStyles,
  readFeedback,
  resolveStyle,
  saveImage,
  snapshotSketch,
  stamp,
  updateFeedback,
} from "../src/store";

let root: string;
let styleDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "review-store-"));
  styleDir = join(root, "a");
  mkdirSync(styleDir);
  writeFileSync(join(styleDir, "sketch.svg"), "<svg>a</svg>");
  mkdirSync(join(root, "b"));
  writeFileSync(join(root, "b", "sketch.svg"), "<svg>b</svg>");
  mkdirSync(join(root, "no-sketch"));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

describe("review store", () => {
  it("listStyles skips folders without sketch.svg", () => {
    expect(listStyles(root)).toEqual(["a", "b"]);
  });

  it("resolveStyle rejects traversal", () => {
    expect(resolveStyle(root, "a")).toBe(styleDir);
    for (const bad of ["..", "../x", "a/b", "%2e%2e", "no-sketch", "zzz", ""]) {
      expect(resolveStyle(root, bad)).toBeNull();
    }
  });

  it("readFeedback returns empty for a missing file", () => {
    expect(readFeedback(styleDir)).toEqual(emptyFeedback());
  });

  it("readFeedback throws on invalid file, never rewrites it", () => {
    const p = join(styleDir, "feedback.json");
    const bytes = '{"version":1,"notes":"x"}';
    writeFileSync(p, bytes);
    expect(() => readFeedback(styleDir)).toThrow(CorruptFeedbackError);
    expect(() => updateFeedback(styleDir, (f) => f)).toThrow(CorruptFeedbackError);
    writeFileSync(join(styleDir, "x"), "");
    expect(readFileSync(p, "utf8")).toBe(bytes);
  });

  it("readFeedback throws CorruptFeedbackError on broken JSON", () => {
    writeFileSync(join(styleDir, "feedback.json"), "{");
    expect(() => readFeedback(styleDir)).toThrow(CorruptFeedbackError);
  });

  it("updateFeedback writes atomically", () => {
    const out = updateFeedback(styleDir, (f) => addNote(f, { target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "hi" }).file);
    expect(out.notes).toHaveLength(1);
    expect(readdirSync(styleDir).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    expect(readFeedback(styleDir).notes[0].text).toBe("hi");
    expect(readFileSync(join(styleDir, "feedback.json"), "utf8").endsWith("\n")).toBe(true);
  });

  it("snapshotSketch copies the current sketch", () => {
    expect(snapshotSketch(styleDir, 2)).toBe("feedback/round-2.svg");
    expect(readFileSync(join(styleDir, "feedback", "round-2.svg"), "utf8")).toBe("<svg>a</svg>");
  });

  it("saveImage numbers per note", () => {
    expect(saveImage(styleDir, "n1", PNG, "image/png")).toBe("feedback/n1-1.png");
    expect(saveImage(styleDir, "n1", PNG, "image/png")).toBe("feedback/n1-2.png");
    expect(saveImage(styleDir, "n2", PNG, "image/jpeg")).toBe("feedback/n2-1.jpg");
    expect(existsSync(join(styleDir, "feedback", "n1-2.png"))).toBe(true);
  });

  it("stamp gives mtimes, 0 when missing", () => {
    const s = stamp(styleDir);
    expect(s.sketch).toBeGreaterThan(0);
    expect(s.feedback).toBe(0);
  });

  it("feedbackFilePath refuses paths outside feedback/", () => {
    snapshotSketch(styleDir, 1);
    expect(feedbackFilePath(styleDir, "feedback/round-1.svg")).toBe(join(styleDir, "feedback", "round-1.svg"));
    for (const bad of ["../spec.json", "feedback/../spec.json", "feedback/missing.png", "sketch.svg", "feedback/"]) {
      expect(feedbackFilePath(styleDir, bad)).toBeNull();
    }
  });

  it("updateFeedback leaves no temp or lock file behind, even when the change throws", () => {
    updateFeedback(styleDir, (f) => addNote(f, { target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "a" }).file);
    expect(() =>
      updateFeedback(styleDir, () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(readdirSync(styleDir).sort()).toEqual(["feedback.json", "sketch.svg"]);
  });

  it("updateFeedback waits for another writer's lock, and takes over a stale one", () => {
    const lock = join(styleDir, "feedback.json.lock");
    writeFileSync(lock, "");
    expect(() => updateFeedback(styleDir, (f) => f)).toThrow(/held by another process/);
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    expect(updateFeedback(styleDir, (f) => f)).toEqual(emptyFeedback());
    expect(existsSync(lock)).toBe(false);
  });
});
