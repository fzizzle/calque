import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { consoleIO, type CliIO } from "./io";
import { DrawingError } from "../drawing";
import { buildReport, ReportError, TINTS, type Tint } from "../report";
import { CorruptFeedbackError, listDesigns, resolveDesign } from "../store";

/**
 * Write the review report for one design, or for every design that has notes.
 *   calque report                              every design → out/calque/<design>.html
 *   calque report <design> [--round N] [--out <file>]
 * `--colour <lilac-green|lilac|green|none>` sets the report's colour; it matches the system's light or dark.
 */

const USAGE = `Usage: calque report [<design> [--round <n>] [--out <file>]] [--colour <${TINTS.join("|")}>]`;

export function runReportCli(
  args: string[],
  io: CliIO = consoleIO,
  dirs: { designs: string; out: string },
  now: () => string = () => new Date().toISOString(),
): number {
  let design: string | undefined;
  let round: number | undefined;
  let out: string | undefined;
  let tint: Tint | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--round") round = Number(args[++i]);
    else if (a === "--out") out = args[++i];
    else if (a === "--colour" || a === "--color") {
      const v = args[++i];
      if (!(TINTS as readonly string[]).includes(v)) {
        io.error(USAGE);
        return 2;
      }
      tint = v as Tint;
    }
    else if (!a.startsWith("--") && design === undefined) design = a;
    else {
      io.error(USAGE);
      return 2;
    }
  }
  if ((round !== undefined && !(Number.isInteger(round) && round > 0)) || (args.includes("--out") && !out) || (!design && (round !== undefined || out))) {
    io.error(USAGE);
    return 2;
  }
  const all = listDesigns(dirs.designs);
  if (design && !all.includes(design)) {
    io.error(`No design ${design}. Designs: ${all.join(", ")}`);
    return 2;
  }
  let failed = false;
  for (const s of design ? [design] : all) {
    try {
      const html = buildReport(resolveDesign(dirs.designs, s)!, s, { round, now: now(), look: tint ? { tint } : undefined });
      const path = out ? resolve(out) : join(dirs.out, `${s}${round ? `-round-${round}` : ""}.html`);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, html);
      io.log(`${s}: ${path}`);
    } catch (e) {
      if (!(e instanceof ReportError || e instanceof CorruptFeedbackError || e instanceof DrawingError)) throw e;
      io.error(`${s}: ${e.message}`);
      failed = true;
    }
  }
  return failed ? 1 : 0;
}
