import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runReportCli } from "../src/cli/report";
import type { FeedbackFile } from "../src/feedback";
import { buildReport, readLook, renderReport, REPORT_CSP, ReportError, viewMatrices } from "../src/report";

const DRAWING =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm"><rect width="420" height="297" fill="#fff"/>' +
  '<g transform="translate(10 10)"><g class="title-block"><path d="M0 0"/></g><g class="view">' +
  '<g transform="translate(100 120) scale(0.2)"><g id="front"><path class="outline body" d="M0 0L10 10"/></g></g>' +
  '<g transform="translate(300 120) scale(0.2)"><g id="back"><path class="outline body" d="M0 0L10 10"/></g></g></g></g></svg>';

const NOW = "2026-11-14T12:00:00.000Z";

const feedback: FeedbackFile = {
  version: 2,
  rounds: [{ n: 1, sentAt: "2026-11-13T10:00:00.000Z", sketchSnapshot: "feedback/round-1.svg" }],
  notes: [
    {
      id: "n1",
      round: 1,
      rounds: [1],
      status: "answered",
      target: { kind: "point", view: "front", parts: ["outline leaf", "collar leaf"], at: [50, -100], sheetAt: [7, 8] },
      text: "tips too long <see ref>",
      images: ["feedback/n1-area.png", "feedback/n1-1.png"],
      thread: [{ by: "claude", at: "2026-11-13T11:00:00.000Z", text: "Shortened the leaf.", commit: "18666e5abcdef" }],
    },
    {
      id: "n2",
      round: null,
      rounds: [],
      status: "draft",
      target: { kind: "box", view: "back", parts: [], box: [0, 0, 100, 50], sheetBox: [1, 2, 3, 4] },
      text: "hangs too stiff",
      images: [],
      thread: [],
    },
    {
      id: "n3",
      round: null,
      rounds: [],
      status: "draft",
      target: { kind: "point", view: "front", parts: ["body"], at: [0, 0], sheetAt: [0, 0] },
      text: "  ",
      images: ["feedback/n3-area.png"],
      thread: [],
    },
  ],
};

const render = (over: Partial<Parameters<typeof renderReport>[0]> = {}) =>
  renderReport({ design: "polo", feedback, drawingSvg: DRAWING, image: (p) => (p.endsWith("n1-1.png") ? "data:image/png;base64,AAAA" : null), now: NOW, ...over });

describe("viewMatrices", () => {
  it("reads each view's garment-to-sheet transform from the groups around it", () => {
    const m = viewMatrices(DRAWING);
    expect(m.front).toEqual({ a: 0.2, b: 0, c: 0, d: 0.2, e: 110, f: 130 });
    expect(m.back?.e).toBe(310);
  });

  it("leaves out a view that is missing or whose transform it can't read", () => {
    expect(viewMatrices("<svg><g id='x'/></svg>")).toEqual({});
    expect(viewMatrices('<svg><g transform="rotate(30)"><g id="front"></g></g></svg>')).toEqual({});
  });
});

describe("renderReport", () => {
  it("is one self-contained page: the sheet, an index and an entry per note", () => {
    const html = render();
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).not.toMatch(/<link|src="http|href="http|onclick=/);
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain(`<head>\n<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}"/>`);
    expect(REPORT_CSP).toMatch(/^default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'sha256-[A-Za-z0-9+/=]+'; base-uri 'none'; form-action 'none'$/);
    expect(html).toContain('<g id="rp-sheet">');
    expect(html).toContain("<h1>polo</h1>");
    expect(html).toContain('id="note-1"');
    expect(html).toContain('id="note-2"');
    expect(html).toContain("Leaf outline, front view");
    expect(html).toContain("Area on the back view");
    // the title block: how many notes and how they stand
    expect(html).toContain("<span>Notes</span><b>2</b>");
    expect(html).toContain("<span>Not sent</span><b>1</b>");
    expect(html).toContain("<span>Answered</span><b>1</b>");
    expect(html).toContain("Agent, 2026-11-13");
    expect(html).not.toContain("Claude");
  });

  it("leaves out blank notes and says how many", () => {
    const html = render();
    expect(html).not.toContain('id="note-3"');
    expect(html).toContain("<span>Left out</span><b>1 blank note</b>");
  });

  it("places marks from garment mm on the current drawing, not from the recorded sheet position", () => {
    const html = render();
    // n1 at (50, -100) garment mm → 110 + 0.2·50, 130 − 0.2·100
    expect(html).toContain('cx="120" cy="110"');
    // n2's box (0,0)-(100,50) in the back view → x 310..330, y 130..140
    expect(html).toContain('x="310" y="130" width="20" height="10"');
    // n1's click area, 28 × 20 round the point, with its badge on the top-right corner
    expect(html).toContain('x="106" y="100" width="28" height="20"');
    expect(html).toContain('class="rp-mark rp-answered rp-pin" cx="134" cy="100"');
    // n2's badge on its box's top-right corner
    expect(html).toContain('class="rp-mark rp-draft rp-pin" cx="330" cy="130"');
  });

  it("draws a draft's badge as the page does: white, with a coloured ring and number", () => {
    const html = render();
    expect(html).toMatch(/class="rp-pin-no rp-draft"[^>]*>2</);
    expect(html).toContain(".rp-pin.rp-draft{fill:#fff;stroke:var(--pin-open)}");
    expect(html).toContain(".rp-pin-no.rp-draft{fill:var(--pin-open)}");
  });

  it("escapes note text and shows the conversation with its commit", () => {
    const html = render();
    expect(html).toContain("tips too long &lt;see ref&gt;");
    expect(html).toContain("Shortened the leaf.");
    expect(html).toContain("commit 18666e5<");
  });

  it("embeds reference images, skips area screenshots, and names an image it can't read", () => {
    const html = render();
    expect(html).toContain('src="data:image/png;base64,AAAA"');
    expect(html).not.toContain("n1-area.png");
    expect(render({ image: () => null })).toContain("Missing image: feedback/n1-1.png");
  });

  it("a round's report holds only that round's notes, placed where they were recorded", () => {
    const html = render({ round: 1 });
    expect(html).toContain("Round 1, sent 2026-11-13");
    expect(html).toContain('id="note-1"');
    expect(html).not.toContain('id="note-2"');
    expect(html).toContain('cx="7" cy="8"');
  });

  it("embeds its typeface, and wears the settings it is given", () => {
    const plain = render();
    expect(plain).toContain("data:font/woff2;base64,");
    expect(plain).toMatch(/<html lang="en">/);
    const html = render({ look: { theme: "dark", tint: "green", size: "large" } });
    expect(html).toContain('<html lang="en" data-theme="dark" data-tint="green" data-size="large">');
  });

  it("says so when there is nothing to report", () => {
    expect(render({ feedback: { version: 2, rounds: [], notes: [] } })).toContain("No notes to report.");
  });

  it("refuses a drawing that isn't an SVG with a viewBox", () => {
    expect(() => render({ drawingSvg: "nope" })).toThrow(ReportError);
    expect(() => render({ drawingSvg: "<svg></svg>" })).toThrow(ReportError);
  });

  it("shows a replied note as sent and now, embedding each round's drawing once", () => {
    const two: FeedbackFile = {
      ...feedback,
      notes: [feedback.notes[0], { ...feedback.notes[0], id: "n4", text: "and here" }, feedback.notes[1]],
    };
    const html = render({ feedback: two, snapshot: (r) => (r === 1 ? DRAWING : null) });
    expect(html.match(/data:image\/svg\+xml;base64,/g)).toHaveLength(1);
    expect(html).toContain('<image id="rp-round-1" x="0" y="0" width="420" height="297"');
    expect(html.match(/<use href="#rp-round-1"\/>/g)).toHaveLength(2);
    expect(html.match(/As sent, round 1/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Close-up of note 1 as sent in round 1"');
    // the draft has no reply: one close-up, no label
    expect(html.split('id="note-2"')[1]).not.toContain("As sent");
  });

  it("shows only now when the round's drawing can't be had, and in a round's own report", () => {
    expect(render({ snapshot: () => null })).not.toContain("As sent");
    expect(render()).not.toContain("As sent");
    expect(render({ round: 1, snapshot: () => DRAWING })).not.toContain("As sent");
  });

  it("shows only now when the round's drawing is not a usable SVG", () => {
    for (const bad of ["<svg>no viewBox</svg>", "not an svg at all"]) {
      const html = render({ snapshot: () => bad });
      expect(html).not.toContain("As sent");
      expect(html).toContain('id="note-1"');
      expect(html).toContain('aria-label="Close-up of note 1"');
    }
  });
});

describe("readLook", () => {
  it("takes the settings it knows and ignores the rest", () => {
    expect(readLook(new URLSearchParams("theme=dark&colour=lilac&size=large"))).toEqual({ theme: "dark", tint: "lilac", size: "large" });
    expect(readLook(new URLSearchParams("theme=pink&colour=red&size=huge"))).toEqual({});
    expect(readLook(new URLSearchParams(""))).toEqual({});
  });
});

describe("buildReport and the report command", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "calque-report-"));
    mkdirSync(join(root, "designs", "polo", "feedback"), { recursive: true });
    writeFileSync(join(root, "designs", "polo", "sketch.svg"), DRAWING);
    writeFileSync(join(root, "designs", "polo", "feedback.json"), JSON.stringify(feedback));
    writeFileSync(join(root, "designs", "polo", "feedback", "n1-1.png"), Buffer.from([1, 2, 3]));
    writeFileSync(join(root, "designs", "polo", "feedback", "round-1.svg"), DRAWING.replace("#fff", "#eee"));
    mkdirSync(join(root, "designs", "bare"));
    writeFileSync(join(root, "designs", "bare", "sketch.svg"), DRAWING);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { log: (m: string) => out.push(m), error: (m: string) => err.push(m) } };
  };
  const dirs = () => ({ designs: join(root, "designs"), out: join(root, "out") });

  it("reads images from the design's feedback folder", () => {
    const html = buildReport(join(root, "designs", "polo"), "polo", { now: NOW });
    expect(html).toContain(`data:image/png;base64,${Buffer.from([1, 2, 3]).toString("base64")}`);
  });

  it("uses the round's snapshot, and refuses a round that doesn't exist", () => {
    expect(buildReport(join(root, "designs", "polo"), "polo", { round: 1, now: NOW })).toContain('fill="#eee"');
    expect(buildReport(join(root, "designs", "polo"), "polo", { now: NOW })).toContain("As sent, round 1");
    writeFileSync(join(root, "designs", "polo", "feedback", "round-1.svg"), "not an svg at all");
    const damaged = buildReport(join(root, "designs", "polo"), "polo", { now: NOW });
    expect(damaged).not.toContain("As sent");
    expect(damaged).toContain('id="note-1"');
    expect(() => buildReport(join(root, "designs", "polo"), "polo", { round: 2, now: NOW })).toThrow(ReportError);
  });

  it("writes one page per design", () => {
    const c = io();
    expect(runReportCli([], c.io, dirs(), () => NOW)).toBe(0);
    expect(readFileSync(join(root, "out", "polo.html"), "utf8")).toContain("<h1>polo</h1>");
    expect(readFileSync(join(root, "out", "bare.html"), "utf8")).toContain("No notes to report.");
    expect(c.out).toHaveLength(2);
  });

  it("writes one design's round to a chosen file", () => {
    const c = io();
    const file = join(root, "x", "r1.html");
    expect(runReportCli(["polo", "--round", "1", "--out", file], c.io, dirs(), () => NOW)).toBe(0);
    expect(readFileSync(file, "utf8")).toContain("Round 1");
  });

  it("sets the colour with --colour", () => {
    const c = io();
    const file = join(root, "x", "green.html");
    expect(runReportCli(["polo", "--colour", "green", "--out", file], c.io, dirs(), () => NOW)).toBe(0);
    expect(readFileSync(file, "utf8")).toContain('data-tint="green"');
    expect(runReportCli(["polo", "--colour", "pink"], c.io, dirs())).toBe(2);
  });

  it("rejects an unknown design, a bad round and options without a design", () => {
    const c = io();
    expect(runReportCli(["nope"], c.io, dirs())).toBe(2);
    expect(runReportCli(["polo", "--round", "x"], c.io, dirs())).toBe(2);
    expect(runReportCli(["--round", "1"], c.io, dirs())).toBe(2);
    expect(runReportCli(["polo", "--round", "9"], c.io, dirs())).toBe(1);
    expect(c.err.join("\n")).toContain("No round 9 for polo.");
  });
});
