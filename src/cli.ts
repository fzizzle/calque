import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { runExportCli } from "./cli/export";
import { runFeedbackCli, runFeedbackWait } from "./cli/feedback";
import { runMcp } from "./cli/mcp";
import { runReportCli } from "./cli/report";
import { runReview } from "./cli/review";
import { VERSION } from "./version";

/**
 * calque [--dir <folder>] <command>
 *
 * The folder holds one subfolder per design, each with a drawing. It is `--dir`, else `CALQUE_DIR`,
 * else `./styles`.
 */

const USAGE = `Usage: calque [--dir <folder>] <command>

  review [--port <n>]            serve the review page
  feedback                       list the notes waiting for a reply
  feedback wait [--timeout <s>]  wait until notes are sent, then list them
  feedback reply <design> <id> "<text>" [--commit <sha>]
  feedback wontfix <design> <id> "<reason>"
  report [<design> [--round <n>] [--out <file>]]
  export [<design> [--round <n>]] [--out <folder>]   hand the notes to someone without calque
  mcp                            serve the notes to an agent over MCP (stdio)

The folder holds one subfolder per design, each with a drawing (SVG, PNG, JPEG, WebP or PDF).
It is --dir, else CALQUE_DIR, else ./styles.`;

/** Take `--name <value>` out of the arguments. Undefined when it isn't there, "" when it has no value. */
function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at < 0 ? undefined : (args.splice(at, 2)[1] ?? "");
}

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
} else if (args.includes("--version")) {
  console.log(VERSION);
} else {
  const dir = option(args, "--dir") ?? process.env.CALQUE_DIR ?? "styles";
  const [cmd, ...rest] = args;
  const designsDir = resolve(dir);

  if (!cmd || !["review", "feedback", "report", "export", "mcp"].includes(cmd) || !dir) {
    console.error(USAGE);
    process.exitCode = 2;
  } else if (!existsSync(designsDir)) {
    console.error(`No folder ${designsDir}. Pass --dir <folder> or set CALQUE_DIR.`);
    process.exitCode = 2;
  } else if (cmd === "review") {
    const port = Number(option(rest, "--port") ?? process.env.PORT ?? 4800);
    if (rest.length || !(Number.isInteger(port) && port >= 0 && port < 65536)) {
      console.error(USAGE);
      process.exitCode = 2;
    } else runReview(designsDir, port);
  } else if (cmd === "feedback" && rest[0] === "wait") process.exitCode = await runFeedbackWait(rest.slice(1), undefined, designsDir);
  else if (cmd === "feedback") process.exitCode = runFeedbackCli(rest, undefined, designsDir);
  else if (cmd === "mcp") process.exitCode = await runMcp(designsDir, process.stdin, process.stdout);
  else if (cmd === "export") process.exitCode = runExportCli(rest, undefined, { designs: designsDir, out: resolve("out/calque") });
  else process.exitCode = runReportCli(rest, undefined, { designs: designsDir, out: resolve("out/calque") });
}
