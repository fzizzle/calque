import { join } from "node:path";
import { consoleIO, type CliIO } from "./io";
import { FeedbackError, pending, reply, type Note } from "../feedback";
import { CorruptFeedbackError, isAreaShot, listDesigns, readFeedback, resolveDesign, updateFeedback } from "../store";

/**
 * The agent's side of the review page.
 *   calque feedback                                   list the notes waiting for a reply
 *   calque feedback wait [--timeout <seconds>]        the same, but first wait until there are some
 *   calque feedback reply <design> <id> "<text>" [--commit <sha>]
 *   calque feedback wontfix <design> <id> "<reason>"
 */

const USAGE =
  'Usage: calque feedback [list | wait [--timeout <seconds>] | reply <design> <id> "<text>" [--commit <sha>] | wontfix <design> <id> "<reason>"]';

const mm = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
const pt = (p: number[]) => p.map(mm).join(", ");

function describeNote(designsDir: string, design: string, n: Note): string {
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

function list(designsDir: string, io: CliIO): number {
  const blocks: string[] = [];
  let broken = false;
  for (const design of listDesigns(designsDir)) {
    try {
      const waiting = pending(readFeedback(resolveDesign(designsDir, design)!));
      blocks.push(...waiting.map((n) => describeNote(designsDir, design, n)));
    } catch (e) {
      // One unreadable file must not hide the other designs' notes.
      if (!(e instanceof CorruptFeedbackError)) throw e;
      io.error(e.message);
      broken = true;
    }
  }
  io.log(blocks.length ? blocks.join("\n\n") : "No notes waiting.");
  return broken ? 1 : 0;
}

/** True when any design has a note waiting. An unreadable file counts, so `wait` stops and reports it. */
function anyWaiting(designsDir: string): boolean {
  return listDesigns(designsDir).some((design) => {
    try {
      return pending(readFeedback(resolveDesign(designsDir, design)!)).length > 0;
    } catch (e) {
      if (e instanceof CorruptFeedbackError) return true;
      throw e;
    }
  });
}

/**
 * Wait until notes have been sent, then list them. An agent runs this in the background and is
 * woken when the user presses Send, so nobody has to say "check feedback". Exits 3 on a timeout.
 */
export async function runFeedbackWait(args: string[], io: CliIO = consoleIO, designsDir: string, everyMs = 300): Promise<number> {
  const ti = args.indexOf("--timeout");
  const seconds = ti >= 0 ? Number(args[ti + 1]) : undefined;
  if (args.length !== (ti >= 0 ? 2 : 0) || (seconds !== undefined && !(seconds > 0))) {
    io.error(USAGE);
    return 2;
  }
  const until = seconds === undefined ? Infinity : Date.now() + seconds * 1000;
  while (!anyWaiting(designsDir)) {
    if (Date.now() >= until) {
      io.log("No notes waiting.");
      return 3;
    }
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return list(designsDir, io);
}

export function runFeedbackCli(args: string[], io: CliIO = consoleIO, designsDir: string): number {
  // --commit <sha> may come anywhere after the command.
  args = [...args];
  let commit: string | undefined;
  const ci = args.indexOf("--commit");
  if (ci >= 0) {
    commit = args[ci + 1];
    args.splice(ci, 2);
    if (!commit) {
      io.error(USAGE);
      return 2;
    }
  }
  const [cmd = "list", design, id, text, ...rest] = args;
  try {
    if (cmd === "list") return list(designsDir, io);
    if (cmd !== "reply" && cmd !== "wontfix") {
      io.error(USAGE);
      return 2;
    }
    if (!design || !id || !text || rest.length) {
      io.error(USAGE);
      return 2;
    }
    const dir = resolveDesign(designsDir, design);
    if (!dir) {
      io.error(`No design ${design}. Designs: ${listDesigns(designsDir).join(", ")}`);
      return 2;
    }
    updateFeedback(dir, (f) => reply(f, id, { text, commit, wontfix: cmd === "wontfix" }, new Date().toISOString()));
    io.log(`${cmd === "wontfix" ? "Declined" : "Answered"} ${design} ${id}.`);
    return 0;
  } catch (e) {
    if (e instanceof FeedbackError || e instanceof CorruptFeedbackError) {
      io.error(e.message);
      return 1;
    }
    throw e;
  }
}
