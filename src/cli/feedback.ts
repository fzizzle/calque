import { consoleIO, type CliIO } from "./io";
import { FeedbackError } from "../feedback";
import { CorruptFeedbackError } from "../store";
import { UnknownDesignError, answerNote, anyWaiting, describeNote, waitingNotes } from "../agent";

/**
 * The agent's side of the review page.
 *   calque feedback                                   list the notes waiting for a reply
 *   calque feedback wait [--timeout <seconds>]        the same, but first wait until there are some
 *   calque feedback reply <design> <id> "<text>" [--commit <sha>]
 *   calque feedback wontfix <design> <id> "<reason>"
 */

const USAGE =
  'Usage: calque feedback [list | wait [--timeout <seconds>] | reply <design> <id> "<text>" [--commit <sha>] | wontfix <design> <id> "<reason>"]';

function list(designsDir: string, io: CliIO): number {
  const { found, broken } = waitingNotes(designsDir);
  for (const m of broken) io.error(m);
  io.log(found.length ? found.map((f) => describeNote(designsDir, f.design, f.note)).join("\n\n") : "No notes waiting.");
  return broken.length ? 1 : 0;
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
    io.log(answerNote(designsDir, design, id, { text, commit, wontfix: cmd === "wontfix" }));
    return 0;
  } catch (e) {
    if (e instanceof UnknownDesignError) {
      io.error(e.message);
      return 2;
    }
    if (e instanceof FeedbackError || e instanceof CorruptFeedbackError) {
      io.error(e.message);
      return 1;
    }
    throw e;
  }
}
