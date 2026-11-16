import { describe, expect, it } from "vitest";
import {
  addNote,
  deleteDraft,
  editDraft,
  emptyFeedback,
  FeedbackError,
  isBlank,
  markDone,
  parseFeedback,
  pending,
  reopen,
  reply,
  sendDrafts,
  type FeedbackFile,
  type Note,
  type Target,
} from "../src/feedback";

const NOW = "2026-11-14T10:00:00.000Z";
const LATER = "2026-11-14T11:00:00.000Z";

const point: Target = { kind: "point", view: "front", parts: ["outline leaf"], at: [41.2, -118], sheetAt: [212.4, 48.1] };

function note(id: string, status: Note["status"], round: number | null = null): Note {
  return { id, round, rounds: round === null ? [] : [round], status, target: point, text: `text ${id}`, images: [], thread: [] };
}

function file(...notes: Note[]): FeedbackFile {
  return { version: 2, rounds: [], notes };
}

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof FeedbackError) return e.code;
    throw e;
  }
  return undefined;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

describe("feedback model", () => {
  it("addNote numbers ids past the highest", () => {
    const { file: f, note: n } = addNote(file(note("n1", "sent", 1), note("n3", "draft")), { target: point, text: "hi" });
    expect(n.id).toBe("n4");
    expect(n.status).toBe("draft");
    expect(n.round).toBeNull();
    expect(f.notes.map((x) => x.id)).toEqual(["n1", "n3", "n4"]);
  });

  it("addNote starts at n1 on an empty file", () => {
    expect(addNote(emptyFeedback(), { target: point, text: "" }).note.id).toBe("n1");
  });

  it("editDraft changes a draft and rejects non-drafts", () => {
    const f = editDraft(file(note("n1", "draft")), "n1", { text: "new" });
    expect(f.notes[0].text).toBe("new");
    expect(code(() => editDraft(file(note("n1", "sent", 1)), "n1", { text: "x" }))).toBe("wrong-status");
    expect(code(() => editDraft(file(), "n9", { text: "x" }))).toBe("not-found");
  });

  it("deleteDraft keeps a reopened note and its thread", () => {
    const f0 = reply(sendDrafts(file(note("n1", "draft")), NOW).file, "n1", { text: "Fixed." }, NOW);
    const f1 = reopen(f0, "n1", "Still wrong.", LATER);
    expect(code(() => deleteDraft(f1, "n1"))).toBe("wrong-status");
  });

  it("deleteDraft removes only drafts", () => {
    expect(deleteDraft(file(note("n1", "draft")), "n1").notes).toEqual([]);
    expect(code(() => deleteDraft(file(note("n1", "sent", 1)), "n1"))).toBe("wrong-status");
  });

  it("sendDrafts leaves blank drafts behind", () => {
    const blank = { ...note("n2", "draft"), text: "  ", images: ["feedback/n2-area.png"] };
    const picture = { ...note("n3", "draft"), text: "", images: ["feedback/n3-area.png", "feedback/n3-1.png"] };
    const { file: f } = sendDrafts(file(note("n1", "draft"), blank, picture), NOW);
    expect(f.notes[0]).toMatchObject({ status: "sent", round: 1 });
    expect(f.notes[1]).toEqual(blank);
    expect(f.notes[2]).toMatchObject({ status: "sent", round: 1 });
    expect(code(() => sendDrafts(file(blank), NOW))).toBe("empty");
  });

  it("isBlank: no words, no conversation, no image of the user's own", () => {
    expect(isBlank({ ...note("n1", "draft"), text: " \n" })).toBe(true);
    expect(isBlank({ ...note("n1", "draft"), text: "", thread: [{ by: "user", at: NOW, text: "still wrong" }] })).toBe(false);
  });

  it("sendDrafts makes one round from all drafts", () => {
    const answered = note("n3", "answered", 0);
    const { file: f, round } = sendDrafts(file(note("n1", "draft"), note("n2", "draft"), answered), NOW);
    expect(round).toEqual({ n: 1, sentAt: NOW, sketchSnapshot: "feedback/round-1.svg" });
    expect(f.rounds).toEqual([round]);
    expect(f.notes[0]).toMatchObject({ status: "sent", round: 1 });
    expect(f.notes[1]).toMatchObject({ status: "sent", round: 1 });
    expect(f.notes[2]).toEqual(answered);
    expect(code(() => sendDrafts(f, LATER))).toBe("empty");
  });

  it("reopen sends the note back through Send", () => {
    const f0 = reply(sendDrafts(file(note("n1", "draft")), NOW).file, "n1", { text: "done it" }, NOW);
    const f1 = reopen(f0, "n1", "still too long", LATER);
    expect(f1.notes[0]).toMatchObject({ status: "draft", round: null });
    expect(f1.notes[0].thread.at(-1)).toEqual({ by: "user", at: LATER, text: "still too long" });
    const { file: f2, round } = sendDrafts(f1, LATER);
    expect(round.n).toBe(2);
    expect(f2.notes[0]).toMatchObject({ status: "sent", round: 2 });
  });

  it("reopen needs text and a closed-out note", () => {
    const f = file(note("n1", "answered", 1), note("n2", "sent", 1));
    expect(code(() => reopen(f, "n1", "  ", NOW))).toBe("invalid");
    expect(code(() => reopen(f, "n2", "x", NOW))).toBe("wrong-status");
    expect(reopen(file(note("n1", "done", 1)), "n1", "x", NOW).notes[0].status).toBe("draft");
  });

  it("reply answers or declines", () => {
    const f = file(note("n1", "sent", 1), note("n2", "sent", 1), note("n3", "draft"));
    const a = reply(f, "n1", { text: "Shortened.", commit: "abc123" }, NOW);
    expect(a.notes[0].status).toBe("answered");
    expect(a.notes[0].thread).toEqual([{ by: "claude", at: NOW, text: "Shortened.", commit: "abc123" }]);
    expect(reply(f, "n2", { text: "No.", wontfix: true }, NOW).notes[1].status).toBe("wontfix");
    expect(code(() => reply(f, "n3", { text: "x" }, NOW))).toBe("wrong-status");
  });

  it("markDone closes answered or declined notes only", () => {
    expect(markDone(file(note("n1", "answered", 1)), "n1").notes[0].status).toBe("done");
    expect(markDone(file(note("n1", "wontfix", 1)), "n1").notes[0].status).toBe("done");
    expect(code(() => markDone(file(note("n1", "sent", 1)), "n1"))).toBe("wrong-status");
  });

  it("pending lists sent notes", () => {
    expect(pending(file(note("n1", "sent", 1), note("n2", "draft"), note("n3", "answered", 1))).map((n) => n.id)).toEqual(["n1"]);
  });

  it("parseFeedback accepts a valid file", () => {
    const f = file(note("n1", "draft"));
    expect(parseFeedback(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });

  it("parseFeedback rejects a box with x1>x2", () => {
    const bad = file({ ...note("n1", "draft"), target: { kind: "box", view: "back", parts: [], box: [10, 0, 5, 5], sheetBox: [0, 0, 1, 1] } });
    expect(code(() => parseFeedback(bad))).toBe("invalid");
  });

  it("parseFeedback rejects unknown status", () => {
    expect(code(() => parseFeedback({ ...file(), notes: [{ ...note("n1", "draft"), status: "maybe" }] }))).toBe("invalid");
  });

  it("functions do not mutate input", () => {
    const f = deepFreeze(file(note("n1", "draft"), note("n2", "sent", 1), note("n3", "answered", 1)));
    addNote(f, { target: point, text: "" });
    editDraft(f, "n1", { text: "x" });
    deleteDraft(f, "n1");
    sendDrafts(f, NOW);
    reply(f, "n2", { text: "x" }, NOW);
    markDone(f, "n3");
    reopen(f, "n3", "x", NOW);
  });
});
