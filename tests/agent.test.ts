import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UnknownDesignError, answerNote, waitingNotes } from "../src/agent";
import { FeedbackError, type FeedbackFile } from "../src/feedback";
import { VERSION } from "../src/version";

let root: string;

const fixture: FeedbackFile = {
  version: 2,
  rounds: [{ n: 1, sentAt: "2026-11-14T10:00:00.000Z", sketchSnapshot: "feedback/round-1.svg" }],
  notes: [
    {
      id: "n2",
      round: 1,
      rounds: [1],
      status: "sent",
      target: { kind: "point", view: "front", parts: ["outline leaf", "collar leaf"], at: [41.234, -118.06], sheetAt: [212.4, 48.1] },
      text: "tips too long",
      images: ["feedback/n2-1.png"],
      thread: [],
    },
    {
      id: "n3",
      round: null,
      rounds: [],
      status: "draft",
      target: { kind: "box", view: "back", parts: [], box: [0, 0, 10, 10], sheetBox: [0, 0, 1, 1] },
      text: "secret draft words",
      images: [],
      thread: [],
    },
  ],
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agent-"));
  for (const s of ["a", "b"]) {
    mkdirSync(join(root, s));
    writeFileSync(join(root, s, "sketch.svg"), "<svg/>");
  }
  writeFileSync(join(root, "a", "feedback.json"), JSON.stringify(fixture));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("waitingNotes", () => {
  it("finds sent notes in every design", () => {
    const w = waitingNotes(root);
    expect(w.found.map((f) => [f.design, f.note.id])).toEqual([["a", "n2"]]);
    expect(w.broken).toEqual([]);
  });

  it("limits itself to one design", () => {
    expect(waitingNotes(root, "b").found).toEqual([]);
  });

  it("reports an unreadable file and still finds the rest", () => {
    writeFileSync(join(root, "b", "feedback.json"), "{not json");
    const w = waitingNotes(root);
    expect(w.broken[0]).toContain("is not valid feedback");
    expect(w.found.map((f) => f.note.id)).toEqual(["n2"]);
  });

  it("throws for a design that does not exist", () => {
    expect(() => waitingNotes(root, "../a")).toThrow(UnknownDesignError);
    expect(() => waitingNotes(root, "../a")).toThrow("No design ../a. Designs: a, b");
  });
});

describe("answerNote", () => {
  it("answers a note once", () => {
    expect(answerNote(root, "a", "n2", { text: "Done.", commit: "abc" })).toBe("Answered a n2.");
    expect(() => answerNote(root, "a", "n2", { text: "Done." })).toThrow(FeedbackError);
  });

  it("says Declined for a wontfix", () => {
    expect(answerNote(root, "a", "n2", { text: "No.", wontfix: true })).toBe("Declined a n2.");
  });

  it("throws for a design that does not exist", () => {
    const run = () => answerNote(root, "../a", "n2", { text: "x" });
    expect(run).toThrow(UnknownDesignError);
    expect(run).toThrow("No design ../a. Designs: a, b");
  });
});

describe("VERSION", () => {
  it("is the package's version", () => {
    expect(VERSION).toBe(JSON.parse(readFileSync("package.json", "utf8")).version);
  });
});
