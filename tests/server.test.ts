import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reply, type Target } from "../src/feedback";
import { createReviewServer } from "../src/server";
import { readFeedback, updateFeedback } from "../src/store";

let root: string;
let designsDir: string;
let server: Server;
let base: string;

const NOW = "2026-11-14T10:00:00.000Z";
const target: Target = { kind: "point", view: "front", parts: ["outline leaf"], at: [1, 2], sheetAt: [3, 4] };

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "review-server-"));
  designsDir = join(root, "designs");
  mkdirSync(join(designsDir, "a"), { recursive: true });
  writeFileSync(join(designsDir, "a", "sketch.svg"), "<svg>a</svg>");
  writeFileSync(join(designsDir, "a", "spec.json"), "{}");
  const pageDir = join(root, "page");
  mkdirSync(pageDir);
  writeFileSync(join(pageDir, "index.html"), "<!doctype html><title>review</title>");
  writeFileSync(join(pageDir, "app.js"), "export {};");
  writeFileSync(join(pageDir, "boot.js"), "// boot");
  writeFileSync(join(root, "package.json"), "{}");
  server = createReviewServer({ designsDir, pageDir, now: () => NOW });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((r) => server.close(r));
  rmSync(root, { recursive: true, force: true });
});

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

async function newNote(text = "tips too long"): Promise<string> {
  const r = await fetch(`${base}/api/designs/a/notes`, json("POST", { target, text }));
  expect(r.status).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

describe("review server", () => {
  it("serves the page", async () => {
    const r = await fetch(`${base}/`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    const js = await fetch(`${base}/page/app.js`);
    expect(js.headers.get("content-type")).toContain("javascript");
    expect((await fetch(`${base}/page/settings.js`)).status).toBe(200);
    expect((await fetch(`${base}/page/theme.css`)).headers.get("content-type")).toContain("text/css");
    const font = await fetch(`${base}/page/fonts/archivo-latin.woff2`);
    expect(font.headers.get("content-type")).toBe("font/woff2");
    expect((await fetch(`${base}/page/fonts/other.woff2`)).status).toBe(404);
  });

  it("the page runs only its own scripts", async () => {
    const r = await fetch(`${base}/`);
    expect(r.headers.get("content-security-policy")).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
    );
    const boot = await fetch(`${base}/page/boot.js`);
    expect(boot.status).toBe(200);
    expect(boot.headers.get("content-type")).toContain("javascript");
  });

  it("lists designs and serves the drawing", async () => {
    expect(await (await fetch(`${base}/api/designs`)).json()).toEqual(["a"]);
    const svg = await fetch(`${base}/api/designs/a/drawing.svg`);
    expect(svg.headers.get("content-type")).toContain("image/svg+xml");
    expect(await svg.text()).toBe("<svg>a</svg>");
    const st = (await (await fetch(`${base}/api/designs/a/stamp`)).json()) as { drawing: number; feedback: number };
    expect(st.drawing).toBeGreaterThan(0);
    expect(await (await fetch(`${base}/api/designs/a/feedback`)).json()).toEqual({ version: 2, rounds: [], notes: [] });
  });

  it("rejects path traversal", async () => {
    for (const p of [
      "/api/designs/..%2F..%2Fetc/feedback",
      "/api/designs/nope/drawing.svg",
      "/api/designs/a/files/feedback/..%2Fspec.json",
      "/page/../package.json",
      "/page/..%2F..%2Fpackage.json",
      "/page/secret.txt",
    ]) {
      expect((await fetch(`${base}${p}`)).status, p).toBe(404);
    }
  });

  it("note lifecycle over HTTP", async () => {
    const id = await newNote();
    const p = await fetch(`${base}/api/designs/a/notes/${id}`, json("PATCH", { text: "tips much too long" }));
    expect(p.status).toBe(200);
    expect(((await p.json()) as { text: string }).text).toBe("tips much too long");
    const s = await fetch(`${base}/api/designs/a/send`, json("POST"));
    expect(await s.json()).toEqual({ n: 1, sentAt: NOW, sketchSnapshot: "feedback/round-1.svg" });
    expect(existsSync(join(designsDir, "a", "feedback", "round-1.svg"))).toBe(true);
    expect((await fetch(`${base}/api/designs/a/files/feedback/round-1.svg`)).status).toBe(200);
    expect((await fetch(`${base}/api/designs/a/notes/${id}`, json("PATCH", { text: "x" }))).status).toBe(409);
  });

  it("PATCH ignores fields the user doesn't own", async () => {
    const id = await newNote();
    await fetch(`${base}/api/designs/a/notes/${id}`, json("PATCH", { text: "y", status: "done", thread: [{ by: "claude" }] }));
    const n = readFeedback(join(designsDir, "a")).notes[0];
    expect(n).toMatchObject({ text: "y", status: "draft", thread: [] });
  });

  it("PATCH keeps thread entries written by the CLI meanwhile", async () => {
    const id = await newNote();
    await fetch(`${base}/api/designs/a/send`, json("POST"));
    updateFeedback(join(designsDir, "a"), (f) => reply(f, id, { text: "Shortened the tips." }, NOW));
    const r = await fetch(`${base}/api/designs/a/notes/${id}/reopen`, json("POST", { text: "still long" }));
    expect(r.status).toBe(200);
    const thread = readFeedback(join(designsDir, "a")).notes[0].thread;
    expect(thread.map((e) => e.by)).toEqual(["claude", "user"]);
  });

  it("done and delete", async () => {
    const id = await newNote();
    expect((await fetch(`${base}/api/designs/a/notes/${id}/done`, json("POST"))).status).toBe(409);
    const id2 = await newNote("second");
    expect((await fetch(`${base}/api/designs/a/notes/${id2}`, { method: "DELETE" })).status).toBe(204);
    expect(readFeedback(join(designsDir, "a")).notes.map((n) => n.id)).toEqual([id]);
    expect((await fetch(`${base}/api/designs/a/notes/n99`, { method: "DELETE" })).status).toBe(404);
  });

  it('send with no drafts is 409 "Nothing to send"', async () => {
    const r = await fetch(`${base}/api/designs/a/send`, json("POST"));
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "Nothing to send." });
  });

  it("rejects a bad note body with 400", async () => {
    const r = await fetch(`${base}/api/designs/a/notes`, json("POST", { target: { kind: "point" }, text: 1 }));
    expect(r.status).toBe(400);
    expect((await fetch(`${base}/api/designs/a/notes`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" })).status).toBe(400);
  });

  it("invalid feedback.json gives 500 and is left as is", async () => {
    const p = join(designsDir, "a", "feedback.json");
    writeFileSync(p, '{"version":2}');
    expect((await fetch(`${base}/api/designs/a/feedback`)).status).toBe(500);
    expect((await fetch(`${base}/api/designs/a/notes`, json("POST", { target, text: "" }))).status).toBe(500);
    expect(readFileSync(p, "utf8")).toBe('{"version":2}');
  });

  it("uploads an image onto a draft", async () => {
    const id = await newNote();
    const r = await fetch(`${base}/api/designs/a/notes/${id}/images`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ path: "feedback/n1-1.png" });
    expect(readFeedback(join(designsDir, "a")).notes[0].images).toEqual(["feedback/n1-1.png"]);
    expect((await fetch(`${base}/api/designs/a/files/feedback/n1-1.png`)).headers.get("content-type")).toBe("image/png");
  });

  it("keeps one area screenshot per note, first in its images", async () => {
    const id = await newNote();
    const png = { method: "POST", headers: { "content-type": "image/png" }, body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };
    await fetch(`${base}/api/designs/a/notes/${id}/images`, png);
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${base}/api/designs/a/notes/${id}/area`, png);
      expect(r.status).toBe(201);
      expect(await r.json()).toEqual({ path: "feedback/n1-area.png" });
    }
    expect(readFeedback(join(designsDir, "a")).notes[0].images).toEqual(["feedback/n1-area.png", "feedback/n1-1.png"]);
    const jpg = await fetch(`${base}/api/designs/a/notes/${id}/area`, { ...png, headers: { "content-type": "image/jpeg" } });
    expect(jpg.status).toBe(415);
  });

  it("removes one image from a draft and its file with it", async () => {
    const id = await newNote();
    const png = { method: "POST", headers: { "content-type": "image/png" }, body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };
    await fetch(`${base}/api/designs/a/notes/${id}/images`, png);
    await fetch(`${base}/api/designs/a/notes/${id}/images`, png);
    await fetch(`${base}/api/designs/a/notes/${id}/area`, png);
    const file = (name: string) => join(designsDir, "a", "feedback", name);
    const del = (name: string) => fetch(`${base}/api/designs/a/notes/${id}/images/${name}`, { method: "DELETE" });

    expect((await del("n1-1.png")).status).toBe(204);
    expect(readFeedback(join(designsDir, "a")).notes[0].images).toEqual(["feedback/n1-area.png", "feedback/n1-2.png"]);
    expect(existsSync(file("n1-1.png"))).toBe(false);
    expect(existsSync(file("n1-2.png"))).toBe(true);

    expect((await del("n1-area.png")).status).toBe(404);
    expect((await del("nope.png")).status).toBe(404);
    expect((await fetch(`${base}/api/designs/a/send`, { method: "POST" })).status).toBe(200);
    expect((await del("n1-2.png")).status).toBe(409);
    expect(existsSync(file("n1-2.png"))).toBe(true);
  });

  it("image upload over 10 MB is 413, and a wrong content type is 415", async () => {
    const id = await newNote();
    const big = await fetch(`${base}/api/designs/a/notes/${id}/images`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(10 * 1024 * 1024 + 1),
    });
    expect(big.status).toBe(413);
    const txt = await fetch(`${base}/api/designs/a/notes/${id}/images`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hi",
    });
    expect(txt.status).toBe(415);
    expect(readFeedback(join(designsDir, "a")).notes[0].images).toEqual([]);
  });

  it("rejects a cross-origin write", async () => {
    const r = await fetch(`${base}/api/designs/a/send`, { method: "POST", headers: { origin: "https://evil.example" } });
    expect(r.status).toBe(403);
  });

  it("rejects a JSON body sent as text/plain", async () => {
    const r = await fetch(`${base}/api/designs/a/notes`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ target, text: "planted" }),
    });
    expect(r.status).toBe(415);
    expect(readFeedback(join(designsDir, "a")).notes).toEqual([]);
  });

  it("an SVG is sent sandboxed", async () => {
    await newNote();
    expect((await fetch(`${base}/api/designs/a/send`, json("POST"))).status).toBe(200);
    for (const path of ["drawing.svg", "files/feedback/round-1.svg"]) {
      const r = await fetch(`${base}/api/designs/a/${path}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-security-policy")).toBe("default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; sandbox");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("serves only images and SVGs from a design's feedback folder, all sandboxed", async () => {
    const files = join(designsDir, "a", "feedback");
    mkdirSync(files, { recursive: true });
    writeFileSync(join(files, "x.html"), "<script>fetch('/api/designs')</script>");
    writeFileSync(join(files, "x.js"), "alert(1)");
    writeFileSync(join(files, "pic.png"), new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    writeFileSync(join(files, "pic.jpeg"), new Uint8Array([0xff, 0xd8]));
    writeFileSync(join(files, "pic.svg"), "<svg/>");
    for (const name of ["x.html", "x.js"]) expect((await fetch(`${base}/api/designs/a/files/feedback/${name}`)).status, name).toBe(404);
    for (const [name, type] of [
      ["pic.png", "image/png"],
      ["pic.jpeg", "image/jpeg"],
      ["pic.svg", "image/svg+xml"],
    ]) {
      const r = await fetch(`${base}/api/designs/a/files/feedback/${name}`);
      expect(r.status, name).toBe(200);
      expect(r.headers.get("content-type"), name).toBe(type);
      expect(r.headers.get("content-security-policy"), name).toBe("default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; sandbox");
      expect(r.headers.get("x-content-type-options"), name).toBe("nosniff");
    }
  });

  it("rejects a foreign Host header (DNS rebinding)", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(`${base}/api/designs`, { headers: { host: "evil.example:4800" } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end();
    });
    expect(status).toBe(403);
  });

  it("accepts its own origin", async () => {
    const r = await fetch(`${base}/api/designs/a/notes`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ target, text: "" }),
    });
    expect(r.status).toBe(201);
  });

  it("unknown routes are 404", async () => {
    expect((await fetch(`${base}/api/nope`)).status).toBe(404);
    expect((await fetch(`${base}/api/designs/a/feedback`, json("DELETE"))).status).toBe(404);
  });
});
