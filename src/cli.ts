import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { runFeedbackCli } from "./cli/feedback";
import { runReportCli } from "./cli/report";
import { runReview } from "./cli/review";

/**
 * calque [--dir <folder>] <command>
 *   review                       open the review page
 *   feedback [list|reply|wontfix …]   the notes waiting for a reply, and replying to them
 *   report [<style> …]           write the report pages
 *
 * The folder holds one subfolder per design, each with a `sketch.svg`. It is `--dir`, else
 * `CALQUE_DIR`, else `./styles`.
 */

const USAGE = "Usage: calque [--dir <folder>] <review | feedback | report> [...]";

const args = process.argv.slice(2);
let dir = process.env.CALQUE_DIR ?? "styles";
const at = args.indexOf("--dir");
if (at >= 0) dir = args.splice(at, 2)[1] ?? "";
const [cmd, ...rest] = args;
const stylesDir = resolve(dir);

if (!cmd || !["review", "feedback", "report"].includes(cmd) || !dir) {
  console.error(USAGE);
  process.exitCode = 2;
} else if (!existsSync(stylesDir)) {
  console.error(`No folder ${stylesDir}. Pass --dir <folder> or set CALQUE_DIR.`);
  process.exitCode = 2;
} else if (cmd === "review") runReview(stylesDir);
else if (cmd === "feedback") process.exitCode = runFeedbackCli(rest, undefined, stylesDir);
else process.exitCode = runReportCli(rest, undefined, { styles: stylesDir, out: resolve("out/calque") });
