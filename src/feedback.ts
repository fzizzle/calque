import { z } from "zod";

/**
 * Review notes on a design's drawing: what the user pinned, what the agent replied, and where each note
 * is in its round trip. Every function here is pure; reading and writing the file is store.ts.
 */

const VecSchema = z.tuple([z.number(), z.number()]);
const RectSchema = z
  .tuple([z.number(), z.number(), z.number(), z.number()])
  .refine(([x1, y1, x2, y2]) => x1 <= x2 && y1 <= y2, "rect corners must be ordered x1<=x2, y1<=y2");
/** `front` and `back` are a garment's views, as toile draws them. `sheet` is a drawing with no views: the whole sheet. */
const ViewSchema = z.enum(["front", "back", "sheet"]);
const SizeSchema = z.tuple([z.number().positive(), z.number().positive()]);

const TargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("point"),
    view: ViewSchema,
    parts: z.array(z.string()),
    at: VecSchema,
    sheetAt: VecSchema,
    /** The click area round the point, in sheet units. Left out on an A3 sheet in mm, where it is 28 × 20. */
    size: SizeSchema.optional(),
  }),
  z.object({ kind: z.literal("box"), view: ViewSchema, parts: z.array(z.string()), box: RectSchema, sheetBox: RectSchema }),
]);

const StatusSchema = z.enum(["draft", "sent", "answered", "done", "wontfix"]);

const ThreadEntrySchema = z.object({
  by: z.enum(["user", "claude"]),
  at: z.string(),
  text: z.string(),
  commit: z.string().optional(),
});

const NoteSchema = z.object({
  id: z.string().regex(/^n\d+$/),
  /** The round the note is out in, or null while it is a draft. */
  round: z.number().int().positive().nullable(),
  /** Every round the note went out in, oldest first. A reopened note stays in its earlier rounds. */
  rounds: z.array(z.number().int().positive()),
  status: StatusSchema,
  target: TargetSchema,
  text: z.string(),
  images: z.array(z.string()),
  thread: z.array(ThreadEntrySchema),
});

const RoundSchema = z.object({ n: z.number().int().positive(), sentAt: z.string(), sketchSnapshot: z.string() });

export const feedbackSchema = z.object({
  version: z.literal(2),
  rounds: z.array(RoundSchema),
  notes: z.array(NoteSchema),
});

/** Version 1 had no `rounds` on a note. Its one known round becomes the history. */
function upgrade(json: unknown): unknown {
  if (typeof json !== "object" || json === null || (json as { version?: unknown }).version !== 1) return json;
  const old = json as { notes?: unknown };
  if (!Array.isArray(old.notes)) return json;
  const notes = old.notes.map((n: unknown) => {
    if (typeof n !== "object" || n === null || "rounds" in n) return n;
    const round = (n as { round?: unknown }).round;
    return { ...n, rounds: typeof round === "number" ? [round] : [] };
  });
  return { ...old, version: 2, notes };
}

export type Vec = [number, number];
export type Rect = [number, number, number, number];
export type ViewId = z.infer<typeof ViewSchema>;
export type Target = z.infer<typeof TargetSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type ThreadEntry = z.infer<typeof ThreadEntrySchema>;
export type Note = z.infer<typeof NoteSchema>;
export type Round = z.infer<typeof RoundSchema>;
export type FeedbackFile = z.infer<typeof feedbackSchema>;
export { TargetSchema };

export class FeedbackError extends Error {
  constructor(
    public code: "not-found" | "wrong-status" | "empty" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "FeedbackError";
  }
}

export function emptyFeedback(): FeedbackFile {
  return { version: 2, rounds: [], notes: [] };
}

export function parseFeedback(json: unknown): FeedbackFile {
  const r = feedbackSchema.safeParse(upgrade(json));
  if (!r.success) throw new FeedbackError("invalid", z.prettifyError(r.error));
  return r.data;
}

function find(f: FeedbackFile, id: string): Note {
  const n = f.notes.find((x) => x.id === id);
  if (!n) throw new FeedbackError("not-found", `No note ${id}.`);
  return n;
}

function need(n: Note, allowed: Status[], action: string): void {
  if (!allowed.includes(n.status)) {
    throw new FeedbackError("wrong-status", `Can't ${action} note ${n.id}: it is ${n.status}.`);
  }
}

function withNote(f: FeedbackFile, id: string, fn: (n: Note) => Note): FeedbackFile {
  return { ...f, notes: f.notes.map((n) => (n.id === id ? fn(n) : n)) };
}

export function addNote(f: FeedbackFile, n: { target: Target; text: string }): { file: FeedbackFile; note: Note } {
  const max = f.notes.reduce((m, x) => Math.max(m, Number(x.id.slice(1))), 0);
  const note: Note = { id: `n${max + 1}`, round: null, rounds: [], status: "draft", target: n.target, text: n.text, images: [], thread: [] };
  return { file: { ...f, notes: [...f.notes, note] }, note };
}

export function editDraft(
  f: FeedbackFile,
  id: string,
  patch: Partial<Pick<Note, "text" | "target" | "images">>,
): FeedbackFile {
  need(find(f, id), ["draft"], "edit");
  const clean: Partial<Note> = {};
  if (patch.text !== undefined) clean.text = patch.text;
  if (patch.target !== undefined) clean.target = patch.target;
  if (patch.images !== undefined) clean.images = patch.images;
  return withNote(f, id, (n) => ({ ...n, ...clean }));
}

export function deleteDraft(f: FeedbackFile, id: string): FeedbackFile {
  const n = find(f, id);
  need(n, ["draft"], "delete");
  if (n.thread.length) throw new FeedbackError("wrong-status", `Can't delete note ${id}: it has a conversation. Send it instead.`);
  return { ...f, notes: f.notes.filter((n) => n.id !== id) };
}

export const isAreaShot = (path: string): boolean => /-area\.png$/.test(path);

/** No words, no conversation and no image of the user's own (the area screenshot is made for them). */
export function isBlank(n: Note): boolean {
  return n.text.trim() === "" && n.thread.length === 0 && !n.images.some((p) => !isAreaShot(p));
}

/** `ext` is the drawing's file type, so the round's snapshot keeps it. Blank drafts stay drafts. */
export function sendDrafts(f: FeedbackFile, now: string, ext = "svg"): { file: FeedbackFile; round: Round } {
  const sendable = (x: Note): boolean => x.status === "draft" && !isBlank(x);
  if (!f.notes.some(sendable)) throw new FeedbackError("empty", "Nothing to send.");
  const n = f.rounds.reduce((m, r) => Math.max(m, r.n), 0) + 1;
  const round: Round = { n, sentAt: now, sketchSnapshot: `feedback/round-${n}.${ext}` };
  const notes = f.notes.map((x) => (sendable(x) ? { ...x, status: "sent" as const, round: n, rounds: [...x.rounds, n] } : x));
  return { file: { ...f, rounds: [...f.rounds, round], notes }, round };
}

export function markDone(f: FeedbackFile, id: string): FeedbackFile {
  need(find(f, id), ["answered", "wontfix"], "mark done");
  return withNote(f, id, (n) => ({ ...n, status: "done" }));
}

export function reopen(f: FeedbackFile, id: string, text: string, now: string): FeedbackFile {
  need(find(f, id), ["answered", "done", "wontfix"], "reopen");
  if (!text.trim()) throw new FeedbackError("invalid", "Say what is still wrong to reopen a note.");
  return withNote(f, id, (n) => ({
    ...n,
    status: "draft",
    round: null,
    thread: [...n.thread, { by: "user", at: now, text }],
  }));
}

export function reply(
  f: FeedbackFile,
  id: string,
  r: { text: string; commit?: string; wontfix?: boolean },
  now: string,
): FeedbackFile {
  need(find(f, id), ["sent"], "reply to");
  if (!r.text.trim()) throw new FeedbackError("invalid", "A reply needs text.");
  const entry: ThreadEntry = { by: "claude", at: now, text: r.text, ...(r.commit ? { commit: r.commit } : {}) };
  return withNote(f, id, (n) => ({ ...n, status: r.wontfix ? "wontfix" : "answered", thread: [...n.thread, entry] }));
}

/** The notes that went out in a round, whatever has happened to them since. */
export function notesInRound(f: FeedbackFile, round: number): Note[] {
  return f.notes.filter((n) => n.rounds.includes(round));
}

export function pending(f: FeedbackFile): Note[] {
  return f.notes.filter((n) => n.status === "sent");
}
