import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

/**
 * A design's drawing, whatever file it is, as one SVG sheet. An SVG is used as it is, an image is
 * wrapped in an SVG of its own pixel size, and a PDF's first page is converted with `pdftocairo`.
 * The page and the report only ever see the sheet.
 */

export type DrawingKind = "svg" | "image" | "pdf";
export type Drawing = { path: string; name: string; ext: string; kind: DrawingKind };

const KINDS: Record<string, DrawingKind> = {
  svg: "svg",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  pdf: "pdf",
};
const IMAGE_MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** The drawing can't be shown: an unreadable image, or a PDF with no converter installed. */
export class DrawingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DrawingError";
  }
}

const extOf = (name: string): string => extname(name).slice(1).toLowerCase();

/** A drawing by file path, or null when the file type isn't one calque shows. */
export function drawingAt(path: string, name: string): Drawing | null {
  const ext = extOf(name);
  const kind = KINDS[ext];
  return kind ? { path, name, ext, kind } : null;
}

/**
 * The drawing in a design's folder: `sketch.*`, else `drawing.*`, else the first drawing file by
 * name. Null when the folder holds none.
 */
export function findDrawing(designDir: string): Drawing | null {
  let names: string[];
  try {
    names = readdirSync(designDir, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.name.startsWith(".") && KINDS[extOf(d.name)])
      .map((d) => d.name)
      .sort();
  } catch {
    return null;
  }
  const stem = (n: string) => n.slice(0, n.length - extname(n).length).toLowerCase();
  const name = names.find((n) => stem(n) === "sketch") ?? names.find((n) => stem(n) === "drawing") ?? names[0];
  return name ? drawingAt(join(designDir, name), name) : null;
}

/** Width and height in pixels of a PNG, JPEG or WebP, read from its header. Null when it can't be read. */
export function imageSize(b: Buffer): [number, number] | null {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR") {
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) {
        i++;
        continue;
      }
      // Start-of-frame markers carry the size; C4, C8 and CC share the range but are tables.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      }
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.length >= 30 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const form = b.toString("latin1", 12, 16);
    if (form === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (form === "VP8L") {
      const bits = b.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    }
    if (form === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  return null;
}

/** The MIME type of a PNG, JPEG or WebP, read from its header whatever the file is called. Null when it isn't one. */
export function imageType(b: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  const size = imageSize(b);
  if (!size || !size[0] || !size[1]) return null;
  return b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : "image/webp";
}

function imageSheet(d: Drawing): string {
  const bytes = readFileSync(d.path);
  const size = imageSize(bytes);
  if (!size || !size[0] || !size[1]) throw new DrawingError(`Can't read the size of ${d.name}. Is it a PNG, JPEG or WebP image?`);
  const [w, h] = size;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">` +
    `<image width="${w}" height="${h}" href="data:${IMAGE_MIME[d.ext]};base64,${bytes.toString("base64")}"/></svg>`
  );
}

function pdfSheet(d: Drawing): string {
  try {
    // "-" writes the SVG to stdout. Only the first page is a sheet.
    return execFileSync("pdftocairo", ["-svg", "-f", "1", "-l", "1", d.path, "-"], { maxBuffer: 256 * 1024 * 1024 }).toString("utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      throw new DrawingError(`${d.name} is a PDF, and showing a PDF needs pdftocairo (part of poppler). Install poppler, or save the drawing as SVG or PNG.`);
    }
    throw new DrawingError(`Couldn't read ${d.name} as a PDF.`);
  }
}

/** Converted sheets by path, kept while the file is unchanged: converting a PDF or a large image is the slow part. */
const cache = new Map<string, { mtimeMs: number; size: number; svg: string }>();
const CACHE_MAX = 24;

/** Character references the browser would read in an attribute: numeric ones, XML's five, and HTML's `&colon;`, `&Tab;`, `&NewLine;`. */
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t", newline: "\n" };
function decodeRefs(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));?/gi, (m, hex: string, dec: string, name: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? m;
    const cp = hex ? parseInt(hex, 16) : Number(dec);
    return cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
  });
}

/** An attribute's value as the browser reads it, quotes off, references decoded, spaces and control characters gone. */
const plainValue = (v: string): string => decodeRefs(/^["']/.test(v) ? v.slice(1, -1) : v).replace(/[\s\x00-\x1f]/g, "");

/** An optional namespace prefix, as in `svg:script` or `xlink:href`. */
const NS = String.raw`(?:[\w.-]+:)?`;
const DANGER = "script|foreignObject|iframe|embed|object";
const VALUE = String.raw`("[^"]*"|'[^']*'|[^\s"'>]+?(?=\/?>|\s|$))`;
const PAIRED = new RegExp(String.raw`<${NS}(${DANGER})\b[\s\S]*?<\/${NS}\1\s*>`, "gi");
const SELF_CLOSED = new RegExp(String.raw`<${NS}(?:${DANGER})\b[^>]*\/>`, "gi");
const LEFT_OVER = new RegExp(String.raw`<\/?${NS}(?:${DANGER})\b`, "gi");
const META = new RegExp(String.raw`<${NS}meta\b[^>]*>`, "gi");
const HANDLER = new RegExp(String.raw`\s+on[a-z]+\s*=\s*${VALUE}`, "gi");
const LINK = new RegExp(String.raw`(\s)${NS}href\s*=\s*${VALUE}`, "gi");
// Only the start tag, so a link-setting animation nested in a harmless one is still found.
const ANIMATION = new RegExp(String.raw`<(${NS}(?:set|animate\w*))\b((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>`, "gi");
// A DOCTYPE, quoted parts and an internal subset included, so a `>` or `]>` in an entity can't end it early.
const DOCTYPE = /<!DOCTYPE\b(?:"[^"]*"|'[^']*'|\[(?:"[^"]*"|'[^']*'|[^\]"'])*\]|[^>"'[])*>/gi;
const ENTITY = /<!ENTITY\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;

/**
 * Drop the obvious ways a drawing could run code or go elsewhere: scripts, `foreignObject`, frames and
 * embeds, `on…` handlers, `javascript:` links (however the value is spelled), animations that set a link,
 * `<meta>` tags (a meta refresh in the report would leave it), any DOCTYPE and its entities (an entity
 * could spell a script out), and XML stylesheets. This is a second line only, since a drawing may come
 * from someone else and a text filter can be got round: the guard is the Content Security Policy on the
 * page, the report and every file served.
 */
export function withoutScripts(svg: string): string {
  let out = svg;
  // Again until nothing changes, so a tag split by another one can't be put back together.
  for (let before = ""; before !== out; ) {
    before = out;
    out = out
      .replace(DOCTYPE, "")
      .replace(ENTITY, "")
      .replace(/<!(?:DOCTYPE|ENTITY)\b/gi, "")
      .replace(/<\?xml-stylesheet\b[\s\S]*?(?:\?>|$)/gi, "")
      .replace(PAIRED, "")
      .replace(SELF_CLOSED, "")
      .replace(LEFT_OVER, "")
      .replace(META, "")
      .replace(HANDLER, "")
      .replace(LINK, (m, lead: string, v: string) => (/^javascript:/i.test(plainValue(v)) ? lead : m))
      .replace(ANIMATION, (m, tag: string, attrs: string, selfClosed: string) => {
        const name = /\battributeName\s*=\s*("[^"]*"|'[^']*')/i.exec(attrs);
        if (!name || !new RegExp(`^${NS}href$`, "i").test(plainValue(name[1]))) return m;
        // Gone, or bare when it has an end tag: an animation with no attributes does nothing.
        return selfClosed ? "" : `<${tag}>`;
      });
  }
  return out;
}

/** The drawing as an SVG sheet. */
export function sheetSvg(d: Drawing): string {
  if (d.kind === "svg") return withoutScripts(readFileSync(d.path, "utf8"));
  const st = statSync(d.path);
  const hit = cache.get(d.path);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.svg;
  const svg = d.kind === "image" ? imageSheet(d) : withoutScripts(pdfSheet(d));
  cache.delete(d.path);
  cache.set(d.path, { mtimeMs: st.mtimeMs, size: st.size, svg });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return svg;
}
