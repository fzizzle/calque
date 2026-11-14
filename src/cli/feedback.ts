import { join } from "node:path";
import { consoleIO, type CliIO } from "./io";
import { FeedbackError, pending, reply, type Note } from "../feedback";
import { CorruptFeedbackError, isAreaShot, listStyles, readFeedback, resolveStyle, updateFeedback } from "../store";

/**
 * Claude's side of the review page.
 *   calque feedback                                   list notes waiting for Claude
 *   calque feedback reply <style> <id> "<text>" [--commit <sha>]
 *   calque feedback wontfix <style> <id> "<reason>"
 */

const USAGE = 'Usage: calque feedback [list | reply <style> <id> "<text>" [--commit <sha>] | wontfix <style> <id> "<reason>"]';

const mm = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
const pt = (p: number[]) => p.map(mm).join(", ");

function describeNote(stylesDir: string, style: string, n: Note): string {
  const t = n.target;
  const where =
    t.kind === "point"
      ? `point at (${pt(t.at)}) garment mm, sheet (${pt(t.sheetAt)})`
      : `box (${pt(t.box)}) garment mm, sheet (${pt(t.sheetBox)})`;
  const lines = [
    `### ${style} ${n.id} (round ${n.round})`,
    `- ${t.view} view: ${t.parts.length ? t.parts.join(", ") : "no named part"}`,
    `- ${where}`,
    "",
    n.text || "(no text)",
  ];
  if (n.images.length) lines.push("", ...n.images.map((p) => `- ${isAreaShot(p) ? "area screenshot" : "image"}: ${join(stylesDir, style, p)}`));
  if (n.thread.length) lines.push("", "Thread so far:", ...n.thread.map((e) => `- ${e.by}: ${e.text}`));
  return lines.join("\n");
}

function list(stylesDir: string, io: CliIO): number {
  const blocks: string[] = [];
  let broken = false;
  for (const style of listStyles(stylesDir)) {
    try {
      const waiting = pending(readFeedback(resolveStyle(stylesDir, style)!));
      blocks.push(...waiting.map((n) => describeNote(stylesDir, style, n)));
    } catch (e) {
      // One unreadable file must not hide the other styles' notes.
      if (!(e instanceof CorruptFeedbackError)) throw e;
      io.error(e.message);
      broken = true;
    }
  }
  io.log(blocks.length ? blocks.join("\n\n") : "No notes waiting.");
  return broken ? 1 : 0;
}

export function runFeedbackCli(args: string[], io: CliIO = consoleIO, stylesDir: string): number {
  const [cmd = "list", style, id, text, ...rest] = args;
  try {
    if (cmd === "list") return list(stylesDir, io);
    if (cmd !== "reply" && cmd !== "wontfix") {
      io.error(USAGE);
      return 2;
    }
    if (!style || !id || !text) {
      io.error(USAGE);
      return 2;
    }
    const dir = resolveStyle(stylesDir, style);
    if (!dir) {
      io.error(`No style ${style}. Styles: ${listStyles(stylesDir).join(", ")}`);
      return 2;
    }
    const ci = rest.indexOf("--commit");
    const commit = ci >= 0 ? rest[ci + 1] : undefined;
    updateFeedback(dir, (f) => reply(f, id, { text, commit, wontfix: cmd === "wontfix" }, new Date().toISOString()));
    io.log(`${cmd === "wontfix" ? "Declined" : "Answered"} ${style} ${id}.`);
    return 0;
  } catch (e) {
    if (e instanceof FeedbackError || e instanceof CorruptFeedbackError) {
      io.error(e.message);
      return 1;
    }
    throw e;
  }
}
