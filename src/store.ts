import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { drawingAt, findDrawing, type Drawing } from "./drawing";
import { emptyFeedback, FeedbackError, parseFeedback, type FeedbackFile } from "./feedback";

/** Disk side of the notes: `<design>/feedback.json` plus `<design>/feedback/`, next to the drawing. */

const FEEDBACK = "feedback.json";
const FILES = "feedback";

/** feedback.json exists but isn't valid. It is never overwritten; the user or Claude must fix it. */
export class CorruptFeedbackError extends Error {
  constructor(path: string, detail: string) {
    super(`${path} is not valid feedback: ${detail}`);
    this.name = "CorruptFeedbackError";
  }
}

export function listStyles(stylesDir: string): string[] {
  return readdirSync(stylesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && findDrawing(join(stylesDir, d.name)))
    .map((d) => d.name)
    .sort();
}

/** The style's directory, or null unless `name` is exactly one of `listStyles`. */
export function resolveStyle(stylesDir: string, name: string): string | null {
  return listStyles(stylesDir).includes(name) ? join(stylesDir, name) : null;
}

export function readFeedback(styleDir: string): FeedbackFile {
  const path = join(styleDir, FEEDBACK);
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
function withLock<T>(styleDir: string, fn: () => T): T {
  const lock = join(styleDir, `${FEEDBACK}.lock`);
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
export function updateFeedback(styleDir: string, fn: (f: FeedbackFile) => FeedbackFile): FeedbackFile {
  return withLock(styleDir, () => {
    const next = fn(readFeedback(styleDir));
    writeAtomic(join(styleDir, FEEDBACK), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  });
}

function filesDir(styleDir: string): string {
  const dir = join(styleDir, FILES);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The design's drawing. The folder is one `listStyles` returned, so it has one unless it was just removed. */
export function drawingOf(styleDir: string): Drawing {
  const d = findDrawing(styleDir);
  if (!d) throw new FeedbackError("not-found", `No drawing in ${styleDir}.`);
  return d;
}

/** Copy the drawing as it is now to `feedback/round-<n>.<ext>`. */
export function snapshotSketch(styleDir: string, round: number): string {
  const d = drawingOf(styleDir);
  const name = `round-${round}.${d.ext}`;
  copyFileSync(d.path, join(filesDir(styleDir), name));
  return `${FILES}/${name}`;
}

/** A round's snapshot as a drawing, or null when the round or its file is missing. */
export function snapshotOf(styleDir: string, f: FeedbackFile, round: number): Drawing | null {
  const r = f.rounds.find((x) => x.n === round);
  const path = r && feedbackFilePath(styleDir, r.sketchSnapshot);
  return path ? drawingAt(path, basename(path)) : null;
}

/** Remove `feedback/<name>` when `feedbackFilePath` resolves it; do nothing otherwise. */
export function removeFeedbackFile(styleDir: string, rel: string): void {
  const path = feedbackFilePath(styleDir, rel);
  if (path) rmSync(path, { force: true });
}

/** Remove a deleted note's images and area screenshot, so nothing is left behind in `feedback/`. */
export function removeNoteFiles(styleDir: string, noteId: string): void {
  const dir = join(styleDir, FILES);
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(`${noteId}-`)) rmSync(join(dir, name), { force: true });
  }
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type ImageType = keyof typeof EXT;
export const IMAGE_TYPES = Object.keys(EXT) as ImageType[];

export function saveImage(styleDir: string, noteId: string, bytes: Buffer, type: ImageType): string {
  const dir = filesDir(styleDir);
  const taken = readdirSync(dir).filter((n) => n.startsWith(`${noteId}-`));
  let k = 1;
  while (taken.some((n) => n.startsWith(`${noteId}-${k}.`))) k++;
  const name = `${noteId}-${k}.${EXT[type]}`;
  writeAtomic(join(dir, name), bytes);
  return `${FILES}/${name}`;
}

/** The note's area screenshot, taken by the page when the note is made. One per note; a new one replaces it. */
export function saveAreaShot(styleDir: string, noteId: string, bytes: Buffer): string {
  const name = `${noteId}-area.png`;
  writeAtomic(join(filesDir(styleDir), name), bytes);
  return `${FILES}/${name}`;
}

/** True for a path saveAreaShot made. */
export { isAreaShot } from "./feedback";

function mtime(path: string): number {
  return existsSync(path) ? statSync(path).mtimeMs : 0;
}

export function stamp(styleDir: string): { sketch: number; feedback: number } {
  const d = findDrawing(styleDir);
  return { sketch: d ? mtime(d.path) : 0, feedback: mtime(join(styleDir, FEEDBACK)) };
}

/** Absolute path for `feedback/<name>` when that file exists, else null. Nothing else is reachable. */
export function feedbackFilePath(styleDir: string, rel: string): string | null {
  const m = /^feedback\/([^/\\]+)$/.exec(rel);
  if (!m || m[1] !== basename(m[1]) || m[1].startsWith(".")) return null;
  const path = join(styleDir, FILES, m[1]);
  return existsSync(path) && statSync(path).isFile() ? path : null;
}
