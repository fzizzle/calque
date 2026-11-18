import type { ExportSheet } from "../src/export";
import type { FeedbackFile } from "../src/feedback";

export const DRAWING =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm"><rect width="420" height="297" fill="#fff"/>' +
  '<g transform="translate(100 120) scale(0.2)"><g id="front"><path class="outline body" d="M0 0L10 10"/></g></g></svg>';

export const feedback: FeedbackFile = {
  version: 2,
  rounds: [
    { n: 1, sentAt: "2026-11-13T10:00:00.000Z", sketchSnapshot: "feedback/round-1.svg" },
    { n: 2, sentAt: "2026-11-14T10:00:00.000Z", sketchSnapshot: "feedback/round-2.svg" },
  ],
  notes: [
    {
      id: "n1",
      round: 1,
      rounds: [1],
      status: "answered",
      target: { kind: "point", view: "front", parts: ["outline leaf", "collar leaf"], at: [50, -100], sheetAt: [7, 8] },
      text: "tips too long",
      images: ["feedback/n1-area.png", "feedback/n1-1.png"],
      thread: [{ by: "claude", at: "2026-11-13T11:00:00.000Z", text: "Shortened the leaf.", commit: "18666e5abcdef" }],
    },
    {
      id: "n2",
      round: 2,
      rounds: [2],
      status: "sent",
      target: { kind: "box", view: "sheet", parts: [], box: [10, 20, 30, 40], sheetBox: [10, 20, 30, 40] },
      text: "hangs too stiff",
      images: [],
      thread: [],
    },
    { id: "n3", round: null, rounds: [], status: "draft", target: { kind: "point", view: "sheet", parts: [], at: [1, 1], sheetAt: [1, 1] }, text: "secret draft", images: [], thread: [] },
    {
      id: "n4",
      round: null,
      rounds: [1],
      status: "draft",
      target: { kind: "point", view: "sheet", parts: [], at: [1, 1], sheetAt: [1, 1] },
      text: "secret draft",
      images: [],
      thread: [{ by: "user", at: "2026-11-15T10:00:00.000Z", text: "again" }],
    },
  ],
};

export const now: ExportSheet = { file: "sketch.svg", kind: "svg", views: { front: { a: 0.2, b: 0, c: 0, d: 0.2, e: 110, f: 130 } } };
export const snapshot = (r: number): ExportSheet | null => ({
  file: `round-${r}.svg`,
  kind: "svg",
  views: { front: { a: 0.1, b: 0, c: 0, d: 0.1, e: 100, f: 100 } },
});

