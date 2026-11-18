import { join, resolve } from "node:path";
import { consoleIO, type CliIO } from "./io";
import { DrawingError } from "../drawing";
import { ExportError, isWithin, writeExport } from "../export";
import { ReportError } from "../report";
import { CorruptFeedbackError, listDesigns, resolveDesign } from "../store";
import { VERSION } from "../version";

/**
 * Hand a design's sent notes to someone without calque, as one folder.
 *   calque export                                   every design with sent notes → out/calque/<design>-notes
 *   calque export <design> [--round N] [--out <folder>]
 */

const USAGE = "Usage: calque export [<design> [--round <n>]] [--out <folder>]";

export function runExportCli(
  args: string[],
  io: CliIO = consoleIO,
  dirs: { designs: string; out: string },
  now: () => string = () => new Date().toISOString(),
): number {
  let design: string | undefined;
  let round: number | undefined;
  let out: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--round") round = Number(args[++i]);
    else if (a === "--out") out = args[++i];
    else if (!a.startsWith("--") && design === undefined) design = a;
    else {
      io.error(USAGE);
      return 2;
    }
  }
  if ((round !== undefined && !(Number.isInteger(round) && round > 0)) || (args.includes("--out") && !out) || (!design && round !== undefined)) {
    io.error(USAGE);
    return 2;
  }
  if (out && isWithin(out, dirs.designs)) {
    io.error(`${out} is in the designs folder. Pick another --out.`);
    return 2;
  }
  const all = listDesigns(dirs.designs);
  if (design && !all.includes(design)) {
    io.error(`No design ${design}. Designs: ${all.join(", ")}`);
    return 2;
  }
  let failed = false;
  for (const s of design ? [design] : all) {
    const folder = design && out ? resolve(out) : join(out ? resolve(out) : dirs.out, `${s}-notes`);
    try {
      const { warnings } = writeExport(resolveDesign(dirs.designs, s)!, s, folder, { round, now: now(), version: VERSION });
      io.log(`${s}: ${folder}`);
      for (const w of warnings) io.error(`${s}: ${w}`);
    } catch (e) {
      if (e instanceof ExportError && !design && e.message.startsWith("Nothing to export")) {
        io.log(`${s}: no sent notes, skipped`);
        continue;
      }
      if (!(e instanceof ExportError || e instanceof ReportError || e instanceof CorruptFeedbackError || e instanceof DrawingError)) throw e;
      io.error(`${s}: ${e.message}`);
      failed = true;
    }
  }
  return failed ? 1 : 0;
}
