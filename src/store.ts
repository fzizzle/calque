import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { emptyFeedback, FeedbackError, parseFeedback, type FeedbackFile } from "./feedback";

/** Disk side of review feedback: `styles/<style>/feedback.json` plus `styles/<style>/feedback/`. */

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
    .filter((d) => d.isDirectory() && existsSync(join(stylesDir, d.name, "sketch.svg")))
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

export function snapshotSketch(styleDir: string, round: number): string {
  const name = `round-${round}.svg`;
  copyFileSync(join(styleDir, "sketch.svg"), join(filesDir(styleDir), name));
  return `${FILES}/${name}`;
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
export const isAreaShot = (path: string): boolean => /-area\.png$/.test(path);

function mtime(path: string): number {
  return existsSync(path) ? statSync(path).mtimeMs : 0;
}

export function stamp(styleDir: string): { sketch: number; feedback: number } {
  return { sketch: mtime(join(styleDir, "sketch.svg")), feedback: mtime(join(styleDir, FEEDBACK)) };
}

/** Absolute path for `feedback/<name>` when that file exists, else null. Nothing else is reachable. */
export function feedbackFilePath(styleDir: string, rel: string): string | null {
  const m = /^feedback\/([^/\\]+)$/.exec(rel);
  if (!m || m[1] !== basename(m[1]) || m[1].startsWith(".")) return null;
  const path = join(styleDir, FILES, m[1]);
  return existsSync(path) && statSync(path).isFile() ? path : null;
}
