import { basename, extname } from "node:path";
import type { DrawingKind } from "./drawing";
import { isAreaShot, type FeedbackFile, type Note } from "./feedback";
import { placedRect } from "./page/geometry.js";
import { placeNote, type Views } from "./report";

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

function target(n: Note, sheet: ExportSheet, label: string, views: Views): Record<string, unknown> {
  const placed = placeNote(n, views);
  const out: Record<string, unknown> = { source: sheet.file, selector: selector(sheet.kind, placedRect(n.target, placed)), "calque:sheet": label };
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
    for (const img of n.images) {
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
