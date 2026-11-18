import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runExportCli } from "../src/cli/export";
import { DRAWING, feedback } from "./export-fixture";

let root: string;
let log: string[];
let err: string[];
const io = { log: (m: string) => log.push(m), error: (m: string) => err.push(m) };
const dirs = () => ({ designs: join(root, "designs"), out: join(root, "out") });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "calque-export-cli-"));
  log = [];
  err = [];
  for (const name of ["a", "b"]) {
    const d = join(root, "designs", name);
    mkdirSync(join(d, "feedback"), { recursive: true });
    writeFileSync(join(d, "sketch.svg"), DRAWING);
    for (const n of [1, 2]) writeFileSync(join(d, "feedback", `round-${n}.svg`), DRAWING);
    writeFileSync(join(d, "feedback", "n1-area.png"), "x");
    writeFileSync(join(d, "feedback", "n1-1.png"), "x");
    writeFileSync(join(d, "feedback.json"), JSON.stringify(name === "a" ? feedback : { ...feedback, notes: [] }));
  }
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("runExportCli", () => {
  it("exports every design with sent notes and skips the rest", () => {
    expect(runExportCli([], io, dirs())).toBe(0);
    expect(existsSync(join(root, "out", "a-notes", "annotations.json"))).toBe(true);
    expect(log).toContain("b: no sent notes, skipped");
    expect(log).toContain(`a: ${join(root, "out", "a-notes")}`);
  });
  it("fails when a named design has nothing to export", () => {
    expect(runExportCli(["b"], io, dirs())).toBe(1);
    expect(err.join("\n")).toContain("Nothing to export for b");
  });
  it("exits 2 for an unknown design or a stray --round", () => {
    expect(runExportCli(["zzz"], io, dirs())).toBe(2);
    expect(err.join("\n")).toContain("No design zzz. Designs: a, b");
    expect(runExportCli(["--round", "1"], io, dirs())).toBe(2);
  });
  it("writes into --out itself for one design", () => {
    const custom = join(root, "custom");
    expect(runExportCli(["a", "--out", custom], io, dirs())).toBe(0);
    expect(existsSync(join(custom, "annotations.json"))).toBe(true);
  });
  it("refuses an --out in the designs folder, so the export can't show up as a design", () => {
    symlinkSync(join(root, "designs"), join(root, "linked"));
    for (const args of [["a", "--out", join(root, "designs", "a-notes")], ["--out", join(root, "designs")], ["--out", join(root, "designs", "x", "y")], ["a", "--out", join(root, "linked", "z")]]) {
      err = [];
      expect(runExportCli(args, io, dirs())).toBe(2);
      expect(err.join("\n")).toContain("is in the designs folder. Pick another --out.");
    }
    expect(readdirSync(join(root, "designs")).sort()).toEqual(["a", "b"]);
  });
  it("puts each design in <out>/<design>-notes with --out and no design", () => {
    const custom = join(root, "custom");
    expect(runExportCli(["--out", custom], io, dirs())).toBe(0);
    expect(existsSync(join(custom, "a-notes", "annotations.json"))).toBe(true);
  });
});
