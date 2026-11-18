import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runFeedbackCli, runFeedbackWait } from "../src/cli/feedback";
import { findDrawing, imageSize, sheetSvg, withoutScripts } from "../src/drawing";
import { addNote, emptyFeedback, notesInRound, parseFeedback, reopen, reply, sendDrafts, type Target } from "../src/feedback";
import { clickRect, clickSize, locationLabel, noteRect, partLabel } from "../src/page/geometry.js";
import { buildReport } from "../src/report";
import { createReviewServer } from "../src/server";
import { listDesigns, readFeedback, updateFeedback } from "../src/store";
import { png } from "./helpers";

const NOW = "2026-11-14T10:00:00.000Z";
const onSheet: Target = { kind: "point", view: "sheet", parts: ["logo"], at: [400, 300], sheetAt: [400, 300], size: [53.33, 38.1] };

let root: string;
let server: Server;
let base: string;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "calque-drawing-"));
  mkdirSync(join(root, "photo"));
  writeFileSync(join(root, "photo", "board.png"), png(800, 600));
  mkdirSync(join(root, "plain"));
  writeFileSync(join(root, "plain", "drawing.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect id="logo" width="10" height="10"/></svg>');
  mkdirSync(join(root, "empty"));
  writeFileSync(join(root, "empty", "notes.txt"), "no drawing here");
  const pageDir = join(root, ".page");
  mkdirSync(pageDir);
  writeFileSync(join(pageDir, "index.html"), "<!doctype html>");
  server = createReviewServer({ designsDir: root, pageDir, now: () => NOW });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  rmSync(root, { recursive: true, force: true });
});

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

describe("any drawing", () => {
  it("a design is a folder with a drawing of any supported kind", () => {
    expect(listDesigns(root)).toEqual(["photo", "plain"]);
    expect(findDrawing(join(root, "photo"))).toMatchObject({ name: "board.png", kind: "image", ext: "png" });
    writeFileSync(join(root, "photo", "sketch.svg"), "<svg/>");
    expect(findDrawing(join(root, "photo"))?.name).toBe("sketch.svg");
  });

  it("reads the size of PNG, JPEG and WebP images", () => {
    expect(imageSize(png(800, 600))).toEqual([800, 600]);
    const jpeg = Buffer.from("ffd8ffe000104a46494600010100000100010000ffc0000b0801c2032001011100", "hex");
    expect(imageSize(jpeg)).toEqual([800, 450]);
    const webp = Buffer.alloc(30);
    webp.write("RIFF", 0, "latin1");
    webp.write("WEBPVP8X", 8, "latin1");
    webp.writeUIntLE(799, 24, 3);
    webp.writeUIntLE(599, 27, 3);
    expect(imageSize(webp)).toEqual([800, 600]);
    expect(imageSize(Buffer.from("not an image"))).toBeNull();
  });

  it("serves an image as an SVG sheet of its own size", async () => {
    const r = await fetch(`${base}/api/designs/photo/drawing.svg`);
    expect(r.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await r.text();
    expect(svg).toContain('viewBox="0 0 800 600"');
    expect(svg).toContain('href="data:image/png;base64,');
  });

  it("drops scripts and handlers from a drawing", () => {
    const svg = withoutScripts('<svg onload="x()"><script>alert(1)</script><a href="javascript:x()"><rect class="a" onclick=\'y()\'/></a></svg>');
    expect(svg).toBe('<svg><a ><rect class="a"/></a></svg>');
    const fo = withoutScripts('<svg><foreignObject width="1" height="1"><iframe srcdoc="x"></iframe></foreignObject><rect/></svg>');
    expect(fo).toBe("<svg><rect/></svg>");
    // A meta refresh breaks out of <svg> once the report pastes the drawing into HTML.
    const meta = withoutScripts('<svg><META http-equiv="refresh" content="0;url=/x"/><me<meta>ta http-equiv="refresh"><rect/></svg>');
    expect(meta).toBe("<svg><rect/></svg>");
    writeFileSync(join(root, "plain", "drawing.svg"), '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>');
    expect(sheetSvg(findDrawing(join(root, "plain"))!)).not.toContain("script");
  });

  it("drops a DOCTYPE and its entities, so an entity can't bring a script back", () => {
    const svg = withoutScripts(
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "&#60;script&#62;alert(1)&#60;/script&#62;"><!ENTITY y "]>">]><svg xmlns="http://www.w3.org/2000/svg">&x;<rect/></svg>',
    );
    expect(svg).not.toMatch(/<!DOCTYPE|<!ENTITY/i);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg">&x;<rect/></svg>');
    expect(withoutScripts('<!doctype svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>')).toBe("<svg/>");
    expect(withoutScripts('<!DOCTYPE svg [<!ENTITY x "a"><svg/>')).not.toMatch(/<!DOCTYPE|<!ENTITY/i);
    expect(withoutScripts('<?xml-stylesheet type="text/xsl" href="x.xsl"?><svg/>')).toBe("<svg/>");
  });

  it("drops a javascript: link written with character references or spaces", () => {
    for (const href of ["&#106;avascript:x()", "&#x6A;avascript:x()", "&#106avascript:x()", "java&#x09;script:x()", " \tJaVaScRiPt&colon;x()", "javascript&#58;x()"]) {
      expect(withoutScripts(`<svg><a href="${href}"><rect/></a></svg>`)).toBe("<svg><a ><rect/></a></svg>");
      expect(withoutScripts(`<svg><a xlink:href='${href}'><rect/></a></svg>`)).toBe("<svg><a ><rect/></a></svg>");
    }
    expect(withoutScripts('<svg><a x:href="javascript:x()" href=javascript:y()><rect/></a></svg>')).toBe("<svg><a  ><rect/></a></svg>");
    expect(withoutScripts('<svg><a href="#javascript"><rect/></a></svg>')).toBe('<svg><a href="#javascript"><rect/></a></svg>');
  });

  it("drops an animation that sets a link", () => {
    const set = withoutScripts('<svg><a><set attributeName="href" to="javascript:x()"/><rect/></a></svg>');
    expect(set).toBe("<svg><a><rect/></a></svg>");
    const animate = withoutScripts(
      '<svg><a><animate attributeName="xlink:href" values="javascript:x()" dur="1s"></animate><animateTransform attributeName = \'&#104;ref\' to="javascript:x()"/><rect/></a></svg>',
    );
    expect(animate).toBe("<svg><a><animate></animate><rect/></a></svg>");
    const nested = withoutScripts('<svg><a id="l"><rect/></a><animate attributeName="opacity"><set href="#l" attributeName="href" to="javascript:x()"/></animate></svg>');
    expect(nested).toBe('<svg><a id="l"><rect/></a><animate attributeName="opacity"></animate></svg>');
    const kept = '<svg><rect><animate attributeName="opacity" from="0" to="1" dur="1s"/></rect></svg>';
    expect(withoutScripts(kept)).toBe(kept);
  });

  it("drops a script with a namespace prefix or no end tag", () => {
    expect(withoutScripts('<svg><svg:script>alert(1)</svg:script><h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(2)</h:script><rect/></svg>')).toBe("<svg><rect/></svg>");
    expect(withoutScripts("<svg><rect/><script>alert(1)//")).not.toMatch(/<script/i);
  });

  it("a round of an image keeps the image, and shows it as it was sent", async () => {
    await fetch(`${base}/api/designs/photo/notes`, json("POST", { target: onSheet, text: "logo too small" }));
    const round = (await (await fetch(`${base}/api/designs/photo/send`, json("POST"))).json()) as { sketchSnapshot: string };
    expect(round.sketchSnapshot).toBe("feedback/round-1.png");
    writeFileSync(join(root, "photo", "board.png"), png(400, 300));
    expect(await (await fetch(`${base}/api/designs/photo/drawing.svg`)).text()).toContain('viewBox="0 0 400 300"');
    expect(await (await fetch(`${base}/api/designs/photo/drawing.svg?round=1`)).text()).toContain('viewBox="0 0 800 600"');
    expect((await fetch(`${base}/api/designs/photo/drawing.svg?round=7`)).status).toBe(404);
  });

  it("reports a note on a plain drawing, sized to its sheet", () => {
    const dir = join(root, "photo");
    updateFeedback(dir, (f) => addNote(f, { target: onSheet, text: "logo too small" }).file);
    const html = buildReport(dir, "photo", { now: NOW });
    expect(html).toContain("Logo");
    expect(html).toContain("at 400, 300");
    expect(html).toContain('viewBox="0 0 800 600"');
    // The close-up is the note's own click area plus a margin, not the 28 × 20 of an A3 sheet.
    expect(html).toContain('viewBox="365.34 275.24 69.33 49.53"');
  });

  it("labels and click areas for a plain drawing", () => {
    expect(partLabel(onSheet)).toBe("Logo");
    expect(partLabel({ ...onSheet, parts: [] })).toBe("Point on the drawing");
    expect(partLabel({ kind: "box", view: "sheet", parts: [], box: [0, 0, 10, 10], sheetBox: [0, 0, 10, 10] })).toBe("Area on the drawing");
    expect(locationLabel(onSheet)).toBe("at 400, 300");
    expect(clickSize(420)).toBeUndefined();
    expect(clickSize(420, 1)).toBeUndefined();
    expect(clickSize(420, 0.5)).toBeUndefined();
    expect(clickSize(420, 4)).toEqual([7, 5]);
    expect(clickSize(840, 2)).toEqual([28, 20]);
    expect(clickSize(840)).toEqual([56, 40]);
    expect(clickRect(100, 100, [56, 40])).toEqual([72, 80, 128, 120]);
    expect(noteRect(onSheet)).toEqual([400 - 53.33 / 2, 300 - 38.1 / 2, 400 + 53.33 / 2, 300 + 38.1 / 2]);
  });

  it("the feedback list describes a note on a plain drawing without garment words", () => {
    updateFeedback(join(root, "photo"), (f) => sendDrafts(addNote(f, { target: onSheet, text: "logo too small" }).file, NOW, "png").file);
    const out: string[] = [];
    runFeedbackCli([], { log: (m) => out.push(m), error: () => {} }, root);
    expect(out.join("\n")).toContain("- drawing: logo");
    expect(out.join("\n")).toContain("point at (400, 300) on the sheet");
    expect(out.join("\n")).not.toContain("garment");
  });
});

describe("rounds keep their notes", () => {
  it("a reopened note stays in the round it first went out in", () => {
    let f = sendDrafts(addNote(emptyFeedback(), { target: onSheet, text: "a" }).file, NOW).file;
    f = reply(f, "n1", { text: "done" }, NOW);
    f = reopen(f, "n1", "not quite", NOW);
    expect(f.notes[0]).toMatchObject({ status: "draft", round: null, rounds: [1] });
    expect(notesInRound(f, 1).map((n) => n.id)).toEqual(["n1"]);
    f = sendDrafts(f, NOW).file;
    expect(f.notes[0]).toMatchObject({ round: 2, rounds: [1, 2] });
    expect(notesInRound(f, 1).map((n) => n.id)).toEqual(["n1"]);
    expect(notesInRound(f, 2).map((n) => n.id)).toEqual(["n1"]);
  });

  it("reads a version 1 file, taking each note's round as its history", () => {
    const v1 = {
      version: 1,
      rounds: [{ n: 1, sentAt: NOW, sketchSnapshot: "feedback/round-1.svg" }],
      notes: [
        { id: "n1", round: 1, status: "sent", target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "a", images: [], thread: [] },
        { id: "n2", round: null, status: "draft", target: { kind: "point", view: "front", parts: [], at: [0, 0], sheetAt: [0, 0] }, text: "b", images: [], thread: [] },
      ],
    };
    const f = parseFeedback(v1);
    expect(f.version).toBe(2);
    expect(f.notes.map((n) => n.rounds)).toEqual([[1], []]);
  });

  it("a round is never recorded without its snapshot", async () => {
    await fetch(`${base}/api/designs/plain/notes`, json("POST", { target: onSheet, text: "a" }));
    rmSync(join(root, "plain", "drawing.svg"));
    writeFileSync(join(root, "plain", "other.txt"), "");
    expect((await fetch(`${base}/api/designs/plain/send`, json("POST"))).ok).toBe(false);
    expect(readFeedback(join(root, "plain")).rounds).toEqual([]);
    expect(readFeedback(join(root, "plain")).notes[0].status).toBe("draft");
  });
});

describe("nothing left behind", () => {
  it("deleting a draft removes its images", async () => {
    const dir = join(root, "plain");
    await fetch(`${base}/api/designs/plain/notes`, json("POST", { target: onSheet, text: "a" }));
    await fetch(`${base}/api/designs/plain/notes/n1/images`, { method: "POST", headers: { "content-type": "image/png" }, body: png(2, 2) });
    await fetch(`${base}/api/designs/plain/notes/n1/area`, { method: "POST", headers: { "content-type": "image/png" }, body: png(2, 2) });
    expect(readdirSync(join(dir, "feedback")).sort()).toEqual(["n1-1.png", "n1-area.png"]);
    expect((await fetch(`${base}/api/designs/plain/notes/n1`, { method: "DELETE" })).status).toBe(204);
    expect(readdirSync(join(dir, "feedback"))).toEqual([]);
  });

  it("an image for a note that was already sent is refused and not saved", async () => {
    const dir = join(root, "plain");
    await fetch(`${base}/api/designs/plain/notes`, json("POST", { target: onSheet, text: "a" }));
    await fetch(`${base}/api/designs/plain/send`, json("POST"));
    const r = await fetch(`${base}/api/designs/plain/notes/n1/images`, { method: "POST", headers: { "content-type": "image/png" }, body: png(2, 2) });
    expect(r.status).toBe(409);
    expect(readdirSync(join(dir, "feedback"))).toEqual(["round-1.svg"]);
  });
});

describe("live changes", () => {
  it("the events stream sends a stamp at once, and another when the notes change", async () => {
    const ctl = new AbortController();
    const r = await fetch(`${base}/api/designs/plain/events`, { signal: ctl.signal });
    expect(r.headers.get("content-type")).toContain("text/event-stream");
    const reader = r.body!.getReader();
    const next = async (): Promise<{ drawing: number; feedback: number }> => {
      for (;;) {
        const { value } = await reader.read();
        const line = new TextDecoder().decode(value).split("\n").find((l) => l.startsWith("data: "));
        if (line) return JSON.parse(line.slice(6));
      }
    };
    expect((await next()).feedback).toBe(0);
    const started = Date.now();
    await fetch(`${base}/api/designs/plain/notes`, json("POST", { target: onSheet, text: "a" }));
    expect((await next()).feedback).toBeGreaterThan(0);
    expect(Date.now() - started).toBeLessThan(1000);
    ctl.abort();
  });
});

describe("feedback commands", () => {
  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { log: (m: string) => out.push(m), error: (m: string) => err.push(m) } };
  };
  const sendOne = () => updateFeedback(join(root, "plain"), (f) => sendDrafts(addNote(f, { target: onSheet, text: "logo too small" }).file, NOW).file);

  it("--commit may come before the reply text", () => {
    sendOne();
    const t = io();
    expect(runFeedbackCli(["reply", "--commit", "abc1234", "plain", "n1", "Made it bigger."], t.io, root)).toBe(0);
    expect(readFeedback(join(root, "plain")).notes[0].thread[0]).toMatchObject({ text: "Made it bigger.", commit: "abc1234" });
    expect(runFeedbackCli(["reply", "plain", "n1", "x", "--commit"], t.io, root)).toBe(2);
    expect(runFeedbackCli(["reply", "plain", "n1", "x", "stray"], t.io, root)).toBe(2);
  });

  it("wait returns the notes as soon as some are sent", async () => {
    const t = io();
    const waiting = runFeedbackWait([], t.io, root, 10);
    setTimeout(sendOne, 40);
    expect(await waiting).toBe(0);
    expect(t.out.join("\n")).toContain("logo too small");
  });

  it("wait gives up after its timeout", async () => {
    const t = io();
    expect(await runFeedbackWait(["--timeout", "0.05"], t.io, root, 10)).toBe(3);
    expect(t.out).toEqual(["No notes waiting."]);
    expect(await runFeedbackWait(["--timeout", "soon"], t.io, root, 10)).toBe(2);
    expect(existsSync(join(root, "plain", "feedback.json"))).toBe(false);
  });
});
