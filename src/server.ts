import { readFileSync, watch } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { z } from "zod";
import { DrawingError, sheetSvg } from "./drawing";
import {
  addNote,
  deleteDraft,
  editDraft,
  FeedbackError,
  markDone,
  reopen,
  sendDrafts,
  TargetSchema,
  type FeedbackFile,
  type Note,
} from "./feedback";
import { buildReport, readLook, ReportError } from "./report";
import {
  CorruptFeedbackError,
  drawingOf,
  feedbackFilePath,
  IMAGE_TYPES,
  isAreaShot,
  listDesigns,
  readFeedback,
  removeFeedbackFile,
  removeNoteFiles,
  resolveDesign,
  saveAreaShot,
  saveImage,
  snapshotOf,
  snapshotDrawing,
  stamp,
  updateFeedback,
  type ImageType,
} from "./store";

/** Local review page: serves the page files and a JSON API over each design's feedback.json. */

const PAGE_FILES = new Set(["index.html", "boot.js", "app.js", "geometry.js", "settings.js", "styles.css", "theme.css"]);
const FONT_FILES = new Set(["archivo-latin.woff2", "archivo-latin-ext.woff2"]);
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const MAX_JSON = 1024 * 1024;
const MAX_IMAGE = 10 * 1024 * 1024;

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const NewNoteBody = z.object({ target: TargetSchema, text: z.string() });
const PatchBody = z.object({
  text: z.string().optional(),
  target: TargetSchema.optional(),
  images: z.array(z.string()).optional(),
});
const ReopenBody = z.object({ text: z.string() });

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > limit) throw new HttpError(413, "Too large.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, "Too large.");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

/**
 * Only this page may talk to the server. A foreign Host means DNS rebinding; a foreign Origin means
 * another website in the user's browser. Either could plant notes that the agent would then act on.
 */
function checkCaller(req: IncomingMessage): void {
  const port = req.socket.localPort;
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hosts.includes(req.headers.host ?? "")) throw new HttpError(403, "Unknown host.");
  const origin = req.headers.origin;
  if (origin !== undefined && !hosts.some((h) => origin === `http://${h}`)) throw new HttpError(403, "Other sites can't use the review server.");
}

async function readJson<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  // A JSON content type forces a CORS preflight, which this server never answers.
  if ((req.headers["content-type"] ?? "").split(";")[0].trim() !== "application/json") {
    throw new HttpError(415, "Send JSON with content-type application/json.");
  }
  const raw = (await readBody(req, MAX_JSON)).toString("utf8");
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new HttpError(400, "Body is not JSON.");
  }
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, z.prettifyError(r.error));
  return r.data;
}

function send(res: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/**
 * A design folder may come from someone else. Anything served from it, opened on its own, would be
 * a document with this origin's powers; this policy leaves it a picture that can run nothing.
 */
const SANDBOX_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; sandbox";

/** The review page loads only its own files and runs no inline script, so a drawing put into it can run nothing. */
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

/** The only files calque writes into a design's `feedback/` folder: images and drawing snapshots. */
const FEEDBACK_FILES = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);

/** One of the page's own files. */
function sendPageFile(res: ServerResponse, path: string): void {
  res.writeHead(200, {
    "content-type": MIME[extname(path)] ?? "application/octet-stream",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...(path.endsWith(".html") ? { "content-security-policy": PAGE_CSP } : {}),
  });
  res.end(readFileSync(path));
}

/** Something from a design folder, sandboxed. @param type its content type */
function sendSandboxed(res: ServerResponse, type: string, body: string | Buffer): void {
  res.writeHead(200, {
    "content-type": type,
    "cache-control": "no-store",
    "content-security-policy": SANDBOX_CSP,
    "x-content-type-options": "nosniff",
  });
  res.end(body);
}

/** A round number from `?round=`, or undefined when there is none. */
function roundParam(url: URL): number | undefined {
  const q = url.searchParams.get("round");
  if (q === null) return undefined;
  const round = Number(q);
  if (!(Number.isInteger(round) && round > 0)) throw new HttpError(400, "round must be a round number.");
  return round;
}

/**
 * Tell the page the moment the drawing or the notes change, over server-sent events. Each message
 * is the design's stamp; the page compares it with the one it has.
 */
function streamChanges(req: IncomingMessage, res: ServerResponse, dir: string): void {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
  const push = () => res.write(`data: ${JSON.stringify(stamp(dir))}\n\n`);
  push();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    clearInterval(beat);
    watcher?.close();
    res.end();
  };
  // A write is a temp file and a rename, so several events arrive together; one message covers them.
  let watcher: ReturnType<typeof watch> | undefined;
  try {
    watcher = watch(dir, () => {
      clearTimeout(timer);
      timer = setTimeout(push, 15);
    });
    watcher.on("error", stop);
  } catch {
    // No watching here (a network drive, say): the page falls back to asking every 2 seconds.
  }
  const beat = setInterval(() => res.write(": still here\n\n"), 25000);
  if (!watcher) return stop();
  req.on("close", stop);
}

function noteOf(f: FeedbackFile, id: string): Note {
  const n = f.notes.find((x) => x.id === id);
  if (!n) throw new FeedbackError("not-found", `No note ${id}.`);
  return n;
}

const FEEDBACK_STATUS = { "not-found": 404, "wrong-status": 409, empty: 409, invalid: 400 } as const;

export function createReviewServer(opts: { designsDir: string; pageDir: string; now?: () => string }): Server {
  const now = opts.now ?? (() => new Date().toISOString());

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    checkCaller(req);
    const url = new URL(req.url ?? "/", "http://localhost");
    let seg: string[];
    try {
      seg = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      throw new HttpError(404, "Not found.");
    }
    const method = req.method ?? "GET";

    if (method === "GET" && (seg.length === 0 || (seg.length === 2 && seg[0] === "page"))) {
      const name = seg.length === 0 ? "index.html" : seg[1];
      if (!PAGE_FILES.has(name)) throw new HttpError(404, "Not found.");
      return sendPageFile(res, join(opts.pageDir, name));
    }
    if (method === "GET" && seg.length === 3 && seg[0] === "page" && seg[1] === "fonts") {
      if (!FONT_FILES.has(seg[2])) throw new HttpError(404, "Not found.");
      return sendPageFile(res, join(opts.pageDir, "fonts", seg[2]));
    }

    if (seg[0] !== "api" || seg[1] !== "designs") throw new HttpError(404, "Not found.");
    if (seg.length === 2 && method === "GET") return send(res, 200, listDesigns(opts.designsDir));

    const dir = resolveDesign(opts.designsDir, seg[2] ?? "");
    if (!dir) throw new HttpError(404, "No such design.");
    const rest = seg.slice(3);
    const route = `${method} ${rest.map((s, i) => (rest[i - 1] === "notes" ? ":id" : s)).join("/")}`;
    const id = rest[1];

    switch (route) {
      case "GET drawing.svg": {
        // The drawing as one SVG sheet, whatever file it is; `?round=N` gives it as that round was sent.
        const round = roundParam(url);
        const drawing = round === undefined ? drawingOf(dir) : snapshotOf(dir, readFeedback(dir), round);
        if (!drawing) throw new HttpError(404, `No round ${round}.`);
        return sendSandboxed(res, MIME[".svg"], sheetSvg(drawing));
      }
      case "GET events":
        return streamChanges(req, res, dir);
      case "GET stamp":
        return send(res, 200, stamp(dir));
      case "GET feedback":
        return send(res, 200, readFeedback(dir));
      case "POST notes": {
        const body = await readJson(req, NewNoteBody);
        let created: Note | undefined;
        updateFeedback(dir, (f) => {
          const r = addNote(f, body);
          created = r.note;
          return r.file;
        });
        return send(res, 201, created);
      }
      case "PATCH notes/:id": {
        const body = await readJson(req, PatchBody);
        if (body.images?.some((p) => !feedbackFilePath(dir, p))) throw new HttpError(400, "Unknown image path.");
        const f = updateFeedback(dir, (f0) => editDraft(f0, id, body));
        return send(res, 200, noteOf(f, id));
      }
      case "DELETE notes/:id":
        updateFeedback(dir, (f) => deleteDraft(f, id));
        removeNoteFiles(dir, id);
        return send(res, 204);
      case "POST notes/:id/done":
        return send(res, 200, noteOf(updateFeedback(dir, (f) => markDone(f, id)), id));
      case "POST notes/:id/reopen": {
        const body = await readJson(req, ReopenBody);
        return send(res, 200, noteOf(updateFeedback(dir, (f) => reopen(f, id, body.text, now())), id));
      }
      case "POST notes/:id/images": {
        const type = (req.headers["content-type"] ?? "").split(";")[0].trim() as ImageType;
        if (!IMAGE_TYPES.includes(type)) throw new HttpError(415, "Only PNG, JPEG or WebP images.");
        const bytes = await readBody(req, MAX_IMAGE);
        // The file is written while the notes are locked, so it can't be left behind by a note
        // that was sent or deleted in the meantime.
        let path = "";
        updateFeedback(dir, (f) => {
          const note = noteOf(f, id);
          if (note.status !== "draft") throw new FeedbackError("wrong-status", `Can't add images to note ${id}: it is ${note.status}.`);
          path = saveImage(dir, id, bytes, type);
          return editDraft(f, id, { images: [...note.images, path] });
        });
        return send(res, 201, { path });
      }
      case "POST notes/:id/area": {
        const type = (req.headers["content-type"] ?? "").split(";")[0].trim();
        if (type !== "image/png") throw new HttpError(415, "The area screenshot must be a PNG.");
        const bytes = await readBody(req, MAX_IMAGE);
        let path = "";
        updateFeedback(dir, (f) => {
          const note = noteOf(f, id);
          if (note.status !== "draft") throw new FeedbackError("wrong-status", `Can't change note ${id}: it is ${note.status}.`);
          path = saveAreaShot(dir, id, bytes);
          return editDraft(f, id, { images: [path, ...note.images.filter((p) => p !== path)] });
        });
        return send(res, 201, { path });
      }
      case "POST send": {
        let round;
        updateFeedback(dir, (f) => {
          const r = sendDrafts(f, now(), drawingOf(dir).ext);
          // Taken before the round is written: a round never exists without its snapshot.
          snapshotDrawing(dir, r.round.n);
          round = r.round;
          return r.file;
        });
        return send(res, 200, round);
      }
    }
    if (method === "DELETE" && rest.length === 4 && rest[0] === "notes" && rest[2] === "images") {
      const name = rest[3];
      const path = `feedback/${name}`;
      updateFeedback(dir, (f) => {
        const note = noteOf(f, id);
        if (note.status !== "draft") throw new FeedbackError("wrong-status", `Can't remove images from note ${id}: it is ${note.status}.`);
        if (!note.images.includes(path) || isAreaShot(path)) throw new FeedbackError("not-found", `No image ${name} on note ${id}.`);
        return editDraft(f, id, { images: note.images.filter((p) => p !== path) });
      });
      removeFeedbackFile(dir, path);
      return send(res, 204);
    }
    if (method === "GET" && rest.length === 1 && rest[0] === "report") {
      const round = roundParam(url);
      // The page passes its settings along, so the report looks the same; unknown values are ignored.
      const look = readLook(url.searchParams);
      const html = buildReport(dir, seg[2], { round, now: now(), backHref: `/?design=${encodeURIComponent(seg[2])}`, look });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
    }
    if (method === "GET" && rest[0] === "files" && rest.length === 3) {
      const path = feedbackFilePath(dir, `${rest[1]}/${rest[2]}`);
      const ext = path ? extname(path).toLowerCase() : "";
      if (path && FEEDBACK_FILES.has(ext)) return sendSandboxed(res, MIME[ext], readFileSync(path));
    }
    throw new HttpError(404, "Not found.");
  }

  return createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (res.headersSent) return res.end();
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      if (e instanceof FeedbackError) return send(res, FEEDBACK_STATUS[e.code], { error: e.message });
      if (e instanceof ReportError) return send(res, 404, { error: e.message });
      if (e instanceof CorruptFeedbackError) return send(res, 500, { error: e.message });
      if (e instanceof DrawingError) return send(res, 422, { error: e.message });
      send(res, 500, { error: (e as Error).message ?? "Server error." });
    });
  });
}
