import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { drawingAt, findDrawing, type Drawing } from "./drawing";
import { emptyFeedback, FeedbackError, parseFeedback, type FeedbackFile } from "./feedback";

/** Disk side of the notes: `<design>/feedback.json` plus `<design>/feedback/`, next to the drawing. */

const FEEDBACK = "feedback.json";
const FILES = "feedback";

/** feedback.json exists but isn't valid. It is never overwritten; the user or the agent must fix it. */
export class CorruptFeedbackError extends Error {
  constructor(path: string, detail: string) {
    super(`${path} is not valid feedback: ${detail}`);
    this.name = "CorruptFeedbackError";
  }
}

export function listDesigns(designsDir: string): string[] {
  return readdirSync(designsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && findDrawing(join(designsDir, d.name)))
    .map((d) => d.name)
    .sort();
}

/** The design's directory, or null unless `name` is exactly one of `listDesigns`. */
export function resolveDesign(designsDir: string, name: string): string | null {
  return listDesigns(designsDir).includes(name) ? join(designsDir, name) : null;
}

export function readFeedback(designDir: string): FeedbackFile {
  const path = join(designDir, FEEDBACK);
  if (!existsSync(path)) return emptyFeedback();
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new CorruptFeedbackError(path, (e as Error).message);
  }
  try {
    return parseFeedback(json);
  } catch (e) {
    if (e instanceof FeedbackError) throw new CorruptFeedbackError(path, e.message);
    throw e;
  }
}

let tmpCount = 0;

/** Each writer gets its own temp file, so the page server and the CLI can't write into each other's. */
function writeAtomic(path: string, data: string | Buffer): void {
  const tmp = `${path}.${process.pid}-${tmpCount++}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

const LOCK_WAIT_MS = 3000;
const LOCK_STALE_MS = 10000;

/**
 * Hold `feedback.json.lock` while `fn` runs, so a read-change-write by the page server can't
 * interleave with one by the CLI and drop a note or a reply. A lock left by a crashed process is
 * taken over once it is 10 s old.
 */
function withLock<T>(designDir: string, fn: () => T): T {
  const lock = join(designDir, `${FEEDBACK}.lock`);
  const giveUp = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (Date.now() - mtime(lock) > LOCK_STALE_MS) rmSync(lock, { force: true });
      else if (Date.now() > giveUp) throw new Error(`${lock} is held by another process. Try again.`);
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

/** Read the file fresh from disk, apply `fn`, write it back atomically. One writer at a time. */
export function updateFeedback(designDir: string, fn: (f: FeedbackFile) => FeedbackFile): FeedbackFile {
  return withLock(designDir, () => {
    const next = fn(readFeedback(designDir));
    writeAtomic(join(designDir, FEEDBACK), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  });
}

function filesDir(designDir: string): string {
  const dir = join(designDir, FILES);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The design's drawing. The folder is one `listDesigns` returned, so it has one unless it was just removed. */
export function drawingOf(designDir: string): Drawing {
  const d = findDrawing(designDir);
  if (!d) throw new FeedbackError("not-found", `No drawing in ${designDir}.`);
  return d;
}

/** Copy the drawing as it is now to `feedback/round-<n>.<ext>`. */
export function snapshotDrawing(designDir: string, round: number): string {
  const d = drawingOf(designDir);
  const name = `round-${round}.${d.ext}`;
  copyFileSync(d.path, join(filesDir(designDir), name));
  return `${FILES}/${name}`;
}

/** A round's snapshot as a drawing, or null when the round or its file is missing. */
export function snapshotOf(designDir: string, f: FeedbackFile, round: number): Drawing | null {
  const r = f.rounds.find((x) => x.n === round);
  const path = r && feedbackFilePath(designDir, r.sketchSnapshot);
  return path ? drawingAt(path, basename(path)) : null;
}

/** Remove `feedback/<name>` when `feedbackFilePath` resolves it; do nothing otherwise. */
export function removeFeedbackFile(designDir: string, rel: string): void {
  const path = feedbackFilePath(designDir, rel);
  if (path) rmSync(path, { force: true });
}

/** Remove a deleted note's images and area screenshot, so nothing is left behind in `feedback/`. */
export function removeNoteFiles(designDir: string, noteId: string): void {
  const dir = join(designDir, FILES);
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(`${noteId}-`)) rmSync(join(dir, name), { force: true });
  }
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type ImageType = keyof typeof EXT;
export const IMAGE_TYPES = Object.keys(EXT) as ImageType[];

export function saveImage(designDir: string, noteId: string, bytes: Buffer, type: ImageType): string {
  const dir = filesDir(designDir);
  const taken = readdirSync(dir).filter((n) => n.startsWith(`${noteId}-`));
  let k = 1;
  while (taken.some((n) => n.startsWith(`${noteId}-${k}.`))) k++;
  const name = `${noteId}-${k}.${EXT[type]}`;
  writeAtomic(join(dir, name), bytes);
  return `${FILES}/${name}`;
}

/** The note's area screenshot, taken by the page when the note is made. One per note; a new one replaces it. */
export function saveAreaShot(designDir: string, noteId: string, bytes: Buffer): string {
  const name = `${noteId}-area.png`;
  writeAtomic(join(filesDir(designDir), name), bytes);
  return `${FILES}/${name}`;
}

/** True for a path saveAreaShot made. */
export { isAreaShot } from "./feedback";

function mtime(path: string): number {
  return existsSync(path) ? statSync(path).mtimeMs : 0;
}

export function stamp(designDir: string): { drawing: number; feedback: number } {
  const d = findDrawing(designDir);
  return { drawing: d ? mtime(d.path) : 0, feedback: mtime(join(designDir, FEEDBACK)) };
}

/**
 * Absolute path for `feedback/<name>` when that file exists, else null. Nothing else is reachable: a
 * symlink, or a `feedback/` that is one, could point anywhere, so neither is followed.
 */
export function feedbackFilePath(designDir: string, rel: string): string | null {
  const m = /^feedback\/([^/\\]+)$/.exec(rel);
  if (!m || m[1] !== basename(m[1]) || m[1].startsWith(".")) return null;
  const dir = join(designDir, FILES);
  const path = join(dir, m[1]);
  try {
    if (!lstatSync(dir).isDirectory() || !lstatSync(path).isFile()) return null;
    return dirname(realpathSync(path)) === join(realpathSync(designDir), FILES) ? path : null;
  } catch {
    return null;
  }
}
