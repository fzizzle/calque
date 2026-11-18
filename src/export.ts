import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { sheetSvg, withoutScripts, type Drawing, type DrawingKind } from "./drawing";
import { isAreaShot, type FeedbackFile, type Note } from "./feedback";
import { placedRect } from "./page/geometry.js";
import { buildReport, placeNote, viewMatrices, type Views } from "./report";
import { drawingOf, feedbackFilePath, readFeedback, snapshotOf } from "./store";

/**
 * A design's sent notes as a W3C Web Annotation collection. Pure: writing the files is the caller's.
 */

/** A drawing in the export folder. `file` is its name there; `views` places a garment note on it. */
export type ExportSheet = { file: string; kind: DrawingKind; views: Views };

const HOME = "https://github.com/fzizzle/calque";
const IMAGE_TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

/** The notes that have been sent, kept to `round` when it is given. */
export function exportedNotes(f: FeedbackFile, round?: number): Note[] {
  return f.notes.filter((n) => n.status !== "draft" && (round === undefined || n.rounds.includes(round)));
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

function selector(kind: DrawingKind, rect: [number, number, number, number]): Record<string, unknown> {
  const [x1, y1, x2, y2] = rect;
  const [x, y, w, h] = [r2(x1), r2(y1), r2(x2 - x1), r2(y2 - y1)];
  if (kind === "svg") {
    return { type: "SvgSelector", value: `<svg xmlns="http://www.w3.org/2000/svg"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></svg>` };
  }
  if (kind === "pdf") {
    return { type: "FragmentSelector", conformsTo: "http://tools.ietf.org/rfc/rfc3778", value: `page=1&viewrect=${x},${y},${w},${h}` };
  }
  return { type: "FragmentSelector", conformsTo: "http://www.w3.org/TR/media-frags/", value: `xywh=${x},${y},${w},${h}` };
}

/** The units of each kind of sheet: the SVG's viewBox, the image's pixels, the PDF page in points as pdftocairo draws it. */
const UNITS: Record<DrawingKind, string> = { svg: "svg user units", image: "px", pdf: "pt, top-left origin" };

function target(n: Note, sheet: ExportSheet, label: string, views: Views): Record<string, unknown> {
  const placed = placeNote(n, views);
  const out: Record<string, unknown> = {
    source: sheet.file,
    selector: selector(sheet.kind, placedRect(n.target, placed)),
    "calque:units": UNITS[sheet.kind],
    "calque:sheet": label,
  };
  if (n.target.kind === "point" && placed.tip) out["calque:point"] = [r2(placed.tip.x), r2(placed.tip.y)];
  return out;
}

export function annotationCollection(input: {
  design: string;
  version: string;
  feedback: FeedbackFile;
  round?: number;
  now: ExportSheet;
  snapshot: (round: number) => ExportSheet | null;
  /** False for an image that won't be in the folder. All are, when left out. */
  hasImage?: (rel: string) => boolean;
}): Record<string, unknown> {
  const { design, feedback, round, now } = input;
  const person = { type: "Person", name: "User" };
  const items: Record<string, unknown>[] = [];

  for (const n of exportedNotes(feedback, round)) {
    const id = `urn:calque:${design}:${n.id}`;
    const r = round ?? n.rounds.at(-1);
    const sheet = r === undefined ? null : input.snapshot(r);
    const targets: Record<string, unknown>[] = [];
    if (sheet) targets.push(target(n, sheet, `round ${r}`, sheet.views));
    if (!sheet || (n.target.view !== "sheet" && now.views[n.target.view])) targets.push(target(n, now, "now", now.views));

    const body: Record<string, unknown>[] = [];
    if (n.text.trim()) body.push({ type: "TextualBody", value: n.text, format: "text/plain", purpose: "commenting" });
    for (const img of n.images.filter(input.hasImage ?? (() => true))) {
      body.push({ type: "Image", id: `images/${basename(img)}`, format: IMAGE_TYPES[extname(img).toLowerCase()] ?? "application/octet-stream", purpose: "describing", "calque:areaShot": isAreaShot(img) });
    }

    const sentAt = feedback.rounds.find((x) => x.n === n.rounds[0])?.sentAt;
    const note: Record<string, unknown> = { id, type: "Annotation", motivation: "commenting" };
    if (sentAt) note.created = sentAt;
    Object.assign(note, {
      creator: person,
      ...(body.length ? { body } : {}),
      target: targets,
      "calque:status": n.status,
      "calque:rounds": n.rounds,
      "calque:view": n.target.view,
      "calque:parts": n.target.parts,
      "calque:kind": n.target.kind,
    });
    if (n.target.view !== "sheet") note[n.target.kind === "point" ? "calque:at" : "calque:box"] = n.target.kind === "point" ? n.target.at : n.target.box;
    items.push(note);

    n.thread.forEach((t, i) => {
      const reply: Record<string, unknown> = {
        id: `${id}:${i + 1}`,
        type: "Annotation",
        motivation: "replying",
        target: id,
        body: { type: "TextualBody", value: t.text, format: "text/plain" },
        created: t.at,
        creator: t.by === "claude" ? { type: "Software", name: "Agent" } : person,
      };
      if (t.commit) reply["calque:commit"] = t.commit;
      items.push(reply);
    });
  }

  return {
    "@context": ["http://www.w3.org/ns/anno.jsonld", { calque: `${HOME}#` }],
    id: `urn:calque:${design}`,
    type: "AnnotationCollection",
    label: `${design} notes`,
    generator: { type: "Software", name: "calque", homepage: HOME, "calque:version": input.version },
    ...(round !== undefined ? { "calque:round": round } : {}),
    total: items.length,
    first: { type: "AnnotationPage", startIndex: 0, items },
  };
}

/** The export can't be written: nothing to export, or a folder it would overwrite. */
export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

/** The path with symlinks followed, as far as it exists. */
function realish(p: string): string {
  const abs = resolve(p);
  if (existsSync(abs)) return realpathSync(abs);
  const up = dirname(abs);
  return up === abs ? abs : join(realish(up), basename(abs));
}

/** True when `path` is `dir` or inside it, following symlinks. */
export function isWithin(path: string, dir: string): boolean {
  const inside = relative(realish(dir), realish(path));
  return !(inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside));
}

/** A folder calque exported before: its annotations.json is calque's collection. Anyone else's is left alone. */
function isEarlierExport(dir: string): boolean {
  try {
    const c = JSON.parse(readFileSync(join(dir, "annotations.json"), "utf8"));
    return c?.type === "AnnotationCollection" && c?.generator?.name === "calque";
  } catch {
    return false;
  }
}

const sheetOf = (d: Drawing): ExportSheet => ({ file: d.name, kind: d.kind, views: d.kind === "image" ? {} : viewMatrices(sheetSvg(d)) });

/**
 * Write a design's sent notes to `outDir`: the drawings (scripts stripped from SVGs), the note images,
 * `report.html` and `annotations.json`. The current drawing is always in; `round` limits the snapshots
 * and the notes. An earlier export in `outDir` is replaced; any other non-empty folder is left alone.
 */
export function writeExport(designDir: string, design: string, outDir: string, opts: { round?: number; now: string; version: string }): { warnings: string[] } {
  const { round } = opts;
  const feedback = readFeedback(designDir);
  const notes = exportedNotes(feedback, round);
  if (!notes.length) throw new ExportError(`Nothing to export for ${design}: no sent notes${round === undefined ? "" : ` in round ${round}`}.`);
  if (isWithin(designDir, outDir)) throw new ExportError(`${outDir} is or holds the design folder. Pick another --out.`);
  if (existsSync(outDir) && !statSync(outDir).isDirectory()) throw new ExportError(`${outDir} is a file. Pick another --out.`);
  if (existsSync(outDir) && readdirSync(outDir).length && !isEarlierExport(outDir)) {
    throw new ExportError(`${outDir} isn't empty and isn't an earlier export. Pick another --out.`);
  }

  const warnings: string[] = [];
  const current = drawingOf(designDir);
  const drawings: Drawing[] = [current];
  const snapshots = new Map<number, Drawing>();
  const rounds = round === undefined ? [...new Set(notes.flatMap((n) => n.rounds))].sort((a, b) => a - b) : [round];
  for (const r of rounds) {
    const d = snapshotOf(designDir, feedback, r);
    if (d) {
      snapshots.set(r, d);
      drawings.push(d);
    } else if (round !== undefined) {
      const rel = feedback.rounds.find((x) => x.n === r)?.sketchSnapshot;
      throw new ExportError(`Round ${r}'s drawing is missing${rel ? ` (${rel})` : ""}. Export without --round to use the current drawing.`);
    } else warnings.push(`Round ${r}'s drawing is missing; its notes point at the current drawing.`);
  }

  // Everything that can fail is built before anything is removed or written.
  const ids = new Set(notes.map((n) => n.id));
  const report = buildReport(designDir, design, { round, now: opts.now, only: (n) => ids.has(n.id) });
  const annotations = annotationCollection({
    design,
    version: opts.version,
    feedback,
    round,
    now: sheetOf(current),
    snapshot: (r) => {
      const d = snapshots.get(r);
      return d ? sheetOf(d) : null;
    },
    hasImage: (rel) => feedbackFilePath(designDir, rel) !== null,
  });

  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const d of drawings) {
    if (d.kind === "svg") writeFileSync(join(outDir, d.name), withoutScripts(readFileSync(d.path, "utf8")));
    else copyFileSync(d.path, join(outDir, d.name));
  }
  for (const rel of new Set(notes.flatMap((n) => n.images))) {
    const path = feedbackFilePath(designDir, rel);
    if (!path) {
      warnings.push(`Image missing: ${rel}`);
      continue;
    }
    mkdirSync(join(outDir, "images"), { recursive: true });
    copyFileSync(path, join(outDir, "images", basename(rel)));
  }
  writeFileSync(join(outDir, "report.html"), report);
  writeFileSync(join(outDir, "annotations.json"), JSON.stringify(annotations, null, 2) + "\n");
  return { warnings };
}
