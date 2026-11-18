import { join } from "node:path";
import { FeedbackError, pending, reply, type Note } from "./feedback";
import { CorruptFeedbackError, isAreaShot, listDesigns, readFeedback, resolveDesign, updateFeedback } from "./store";

/** The agent's side of the notes: list them, wait for them, answer them. The CLI and the MCP server share this. */

const mm = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
const pt = (p: number[]) => p.map(mm).join(", ");

export function describeNote(designsDir: string, design: string, n: Note): string {
  const t = n.target;
  // On a garment view the first position is in the garment's own mm; a plain drawing has only its sheet.
  const where =
    t.view === "sheet"
      ? t.kind === "point"
        ? `point at (${pt(t.sheetAt)}) on the sheet`
        : `box (${pt(t.sheetBox)}) on the sheet`
      : t.kind === "point"
        ? `point at (${pt(t.at)}) garment mm, sheet (${pt(t.sheetAt)})`
        : `box (${pt(t.box)}) garment mm, sheet (${pt(t.sheetBox)})`;
  const lines = [
    `### ${design} ${n.id} (round ${n.round})`,
    `- ${t.view === "sheet" ? "drawing" : `${t.view} view`}: ${t.parts.length ? t.parts.join(", ") : "no named part"}`,
    `- ${where}`,
    "",
    n.text || "(no text)",
  ];
  if (n.images.length) lines.push("", ...n.images.map((p) => `- ${isAreaShot(p) ? "area screenshot" : "image"}: ${join(designsDir, design, p)}`));
  if (n.thread.length) lines.push("", "Thread so far:", ...n.thread.map((e) => `- ${e.by}: ${e.text}`));
  return lines.join("\n");
}

export type Waiting = { found: { design: string; note: Note }[]; broken: string[] };

export class UnknownDesignError extends Error {
  constructor(design: string, designsDir: string) {
    super(`No design ${design}. Designs: ${listDesigns(designsDir).join(", ")}`);
    this.name = "UnknownDesignError";
  }
}

/** The sent notes nobody has answered, in one design or all. An unreadable file is reported in `broken`, not thrown. */
export function waitingNotes(designsDir: string, design?: string): Waiting {
  const designs = listDesigns(designsDir);
  if (design !== undefined && !designs.includes(design)) throw new UnknownDesignError(design, designsDir);
  const out: Waiting = { found: [], broken: [] };
  for (const d of design === undefined ? designs : [design]) {
    try {
      for (const note of pending(readFeedback(resolveDesign(designsDir, d)!))) out.found.push({ design: d, note });
    } catch (e) {
      // One unreadable file must not hide the other designs' notes.
      if (!(e instanceof CorruptFeedbackError)) throw e;
      out.broken.push(e.message);
    }
  }
  return out;
}

/** True when any design has a note waiting. An unreadable file counts, so `wait` stops and reports it. */
export function anyWaiting(designsDir: string): boolean {
  return listDesigns(designsDir).some((design) => {
    try {
      return pending(readFeedback(resolveDesign(designsDir, design)!)).length > 0;
    } catch (e) {
      if (e instanceof CorruptFeedbackError) return true;
      throw e;
    }
  });
}

/** Answer or decline one note. Returns the line to show. */
export function answerNote(
  designsDir: string,
  design: string,
  id: string,
  r: { text: string; commit?: string; wontfix?: boolean },
  now: string = new Date().toISOString(),
): string {
  const dir = resolveDesign(designsDir, design);
  if (!dir) throw new UnknownDesignError(design, designsDir);
  updateFeedback(dir, (f) => reply(f, id, r, now));
  return `${r.wontfix ? "Declined" : "Answered"} ${design} ${id}.`;
}
