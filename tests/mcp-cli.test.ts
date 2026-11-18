import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mcp-cli-"));
  mkdirSync(join(root, "a"));
  writeFileSync(join(root, "a", "sketch.svg"), "<svg/>");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const rpc = (id: number, method: string, params?: object) => JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });

describe("calque mcp", () => {
  it("answers lines however the writes cut them, and exits 0 when stdin closes", async () => {
    const child = spawn("node", ["bin/calque.mjs", "--dir", root, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const exited = new Promise<number | null>((r) => child.on("close", r));
    const ping = rpc(3, "ping");
    const init = rpc(1, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } });

    child.stdin.write(`${init}\n${rpc(2, "tools/list")}\n`);
    await new Promise((r) => setTimeout(r, 100));
    child.stdin.write(ping.slice(0, 12));
    await new Promise((r) => setTimeout(r, 100));
    child.stdin.write(`${ping.slice(12)}\n`);
    await new Promise((r) => setTimeout(r, 300));
    child.stdin.end();

    expect(await exited).toBe(0);
    const lines = out.split("\n").filter(Boolean);
    expect(lines).toHaveLength(3);
    const msgs = lines.map((l) => JSON.parse(l));
    expect(msgs.every((m) => m.jsonrpc === "2.0")).toBe(true);
    expect(msgs.map((m) => m.id).sort()).toEqual([1, 2, 3]);
  });

  it("exits 2 for a missing folder, with nothing on stdout", () => {
    const r = spawnSync("node", ["bin/calque.mjs", "--dir", join(root, "nope"), "mcp"], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("No folder");
    expect(r.stdout).toBe("");
  });
});
