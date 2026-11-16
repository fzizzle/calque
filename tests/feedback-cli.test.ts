import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runFeedbackCli } from "../src/cli/feedback";
import type { FeedbackFile } from "../src/feedback";
import { readFeedback } from "../src/store";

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

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { log: (m: string) => out.push(m), error: (m: string) => err.push(m) } };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "review-cli-"));
  for (const s of ["a", "b"]) {
    mkdirSync(join(root, s));
    writeFileSync(join(root, s, "sketch.svg"), "<svg/>");
  }
  writeFileSync(join(root, "a", "feedback.json"), JSON.stringify(fixture));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("feedback CLI", () => {
  it("list prints sent notes only", () => {
    const t = io();
    expect(runFeedbackCli([], t.io, root)).toBe(0);
    const text = t.out.join("\n");
    expect(text).toContain("n2");
    expect(text).toContain("tips too long");
    expect(text).toContain(join(root, "a", "feedback/n2-1.png"));
    expect(text).toContain("front view: outline leaf, collar leaf");
    expect(text).toContain("41.2, -118.1");
    expect(text).not.toContain("secret draft words");
  });

  it("list says when nothing waits", () => {
    rmSync(join(root, "a", "feedback.json"));
    const t = io();
    expect(runFeedbackCli(["list"], t.io, root)).toBe(0);
    expect(t.out.join("\n")).toBe("No notes waiting.");
  });

  it("reply records commit", () => {
    const t = io();
    expect(runFeedbackCli(["reply", "a", "n2", "Shortened the tips.", "--commit", "abc123"], t.io, root)).toBe(0);
    const n = readFeedback(join(root, "a")).notes[0];
    expect(n.status).toBe("answered");
    expect(n.thread[0]).toMatchObject({ by: "claude", text: "Shortened the tips.", commit: "abc123" });
  });

  it("wontfix records the reason", () => {
    const t = io();
    expect(runFeedbackCli(["wontfix", "a", "n2", "The spec fixes that length."], t.io, root)).toBe(0);
    expect(readFeedback(join(root, "a")).notes[0].status).toBe("wontfix");
  });

  it("reply to a draft exits 1", () => {
    const t = io();
    expect(runFeedbackCli(["reply", "a", "n3", "x"], t.io, root)).toBe(1);
    expect(t.err.join("\n")).toContain("draft");
  });

  it("usage errors exit 2", () => {
    const t = io();
    expect(runFeedbackCli(["reply", "a"], t.io, root)).toBe(2);
    expect(runFeedbackCli(["reply", "zzz", "n2", "x"], t.io, root)).toBe(2);
    expect(runFeedbackCli(["frobnicate"], t.io, root)).toBe(2);
  });

  it("list reports a broken file and still lists the other designs", () => {
    writeFileSync(join(root, "b", "feedback.json"), "{not json");
    const t = io();
    expect(runFeedbackCli([], t.io, root)).toBe(1);
    expect(t.out.join("\n")).toContain("tips too long");
    expect(t.err.join("\n")).toContain("is not valid feedback");
  });
});
