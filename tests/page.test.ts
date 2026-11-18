import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reply } from "../src/feedback";
import { createReviewServer } from "../src/server";
import { readFeedback, updateFeedback } from "../src/store";
import { png } from "./helpers";

/**
 * The review page in a real browser: pin, drag, type, send, a reply arriving, reopen. It needs a
 * Chromium or Chrome on the machine (or CALQUE_BROWSER pointing at one) and is skipped without.
 */

function findBrowser(): string | undefined {
  if (process.env.CALQUE_BROWSER) return process.env.CALQUE_BROWSER;
  for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome"]) {
    try {
      return execFileSync("which", [name], { encoding: "utf8" }).trim() || undefined;
    } catch {
      // not this one
    }
  }
  return undefined;
}

const browserPath = findBrowser();
const repo = fileURLToPath(new URL("..", import.meta.url));

describe.skipIf(!browserPath)("the review page in a browser", () => {
  let browser: Browser;
  let page: Page;
  let root: string;
  let server: Server;
  let base: string;
  const errors: string[] = [];

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: browserPath });
    // A cold browser's first page can take longer than a hook's default 10 s on a slow machine.
    // Open it here, where there is time, so no test's setup has to wait for it.
    await (await browser.newPage()).close();
  }, 60000);
  afterAll(async () => {
    await browser?.close();
  });

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "calque-page-"));
    // Only the drawing: notes made in examples/ are the owner's and stay out of the tests.
    mkdirSync(join(root, "tee"));
    copyFileSync(join(repo, "examples", "tee-crew-001", "sketch.svg"), join(root, "tee", "sketch.svg"));
    mkdirSync(join(root, "board"));
    writeFileSync(join(root, "board", "board.png"), png(800, 600));
    server = createReviewServer({ designsDir: root, pageDir: join(repo, "src", "page") });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
    page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    errors.length = 0;
    page.on("pageerror", (e) => errors.push(e.message));
    // The review page must work under its own policy. On the report and on a raw SVG a refusal is the
    // expected end of the hostile drawings below, so only the review page counts.
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text()) && new URL(page.url()).pathname === "/") errors.push(m.text());
    });
  }, 30000);

  // A setup that failed part-way must not stop the rest from being cleared away, or it takes the next test with it.
  afterEach(async () => {
    await page?.close();
    server?.closeAllConnections();
    if (server?.listening) await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
    expect(errors).toEqual([]);
  }, 30000);

  async function open(design: string): Promise<void> {
    await page.goto(base);
    await page.selectOption("#designPick", design);
    await page.waitForSelector("#sheet svg");
    await expect.poll(() => page.locator("#designName").textContent()).toBe(design);
  }

  /** A point on the front view, as fractions of its box. */
  async function onFront(fx: number, fy: number): Promise<{ x: number; y: number }> {
    const box = (await page.locator("#sheet svg #front").boundingBox())!;
    return { x: box.x + box.width * fx, y: box.y + box.height * fy };
  }

  it("pin, type, send, see the reply arrive, reopen", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    const draft = page.locator(".note textarea[data-id]");
    await expect.poll(() => draft.count()).toBe(1);
    // The new note is ready to type in, and has a mark on the sheet.
    expect(await draft.evaluate((el) => el === el.ownerDocument.activeElement)).toBe(true);
    expect(await page.locator(".review-pin").count()).toBe(1);
    await page.keyboard.type("hem too long");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 1 note");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    expect(await page.locator("#sentText").textContent()).toBe("Sent round 1. Tell your agent: check feedback");

    const dir = join(root, "tee");
    const note = readFeedback(dir).notes[0];
    expect(note).toMatchObject({ id: "n1", status: "sent", text: "hem too long", round: 1, rounds: [1] });
    expect(note.target.view).toBe("front");
    expect(note.images).toEqual(["feedback/n1-area.png"]);

    // A reply from the command line shows up without a reload, and quickly.
    const started = Date.now();
    updateFeedback(dir, (f) => reply(f, "n1", { text: "Shortened by 20 mm.", commit: "abc1234" }, new Date().toISOString()));
    await expect.poll(() => page.locator('.note[data-status="answered"]').count(), { interval: 20 }).toBe(1);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(await page.locator(".thread").textContent()).toContain("Shortened by 20 mm.");
    expect(await page.locator(".thread .who").first().textContent()).toMatch(/^Agent(, in [0-9a-f]{7})?$/);

    await page.click("text=Reopen");
    await page.keyboard.type("still too long");
    await page.click("text=Reopen with reply");
    await expect.poll(() => page.locator('.note[data-status="draft"]').count()).toBe(1);
    // Round 1 still shows the note it went out with.
    await page.click("text=Round 1");
    await expect.poll(() => page.locator("#matMessage").textContent()).toContain("Round 1, as sent");
    expect(await page.locator(".note").count()).toBe(1);
    expect(await page.locator(".review-pin").count()).toBe(1);
    // Nothing is sent from an old round; Now brings the button back, and the line that says what to tell the agent.
    expect(await page.locator("#send").isHidden()).toBe(true);
    expect(await page.locator("#sentLine").isHidden()).toBe(true);
    await page.click("#rounds >> text=Now");
    await expect.poll(() => page.locator("#send").isVisible()).toBe(true);
    expect(await page.locator("#sentLine").isVisible()).toBe(true);
    expect(await page.locator("#sentText").textContent()).toBe("Sent round 1. Tell your agent: check feedback");
  }, 30000);

  it("an image over 10 MB is refused on the page", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.evaluate(`(() => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(11 * 1024 * 1024)], "huge.png", { type: "image/png" }));
      document.querySelector(".note textarea").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    })()`);
    await expect.poll(() => page.locator("#status").textContent()).toBe("huge.png is over 10 MB. Attach a smaller one.");
    expect(await page.locator(".note-images img").count()).toBe(0);
    // The message is the page's own, so a save that succeeds afterwards doesn't wipe it.
    await page.keyboard.type("too big");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("too big");
    expect(await page.locator("#status").textContent()).toBe("huge.png is over 10 MB. Attach a smaller one.");
  }, 30000);

  it("a round's drawing that arrives late doesn't replace the one on screen", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("hem too long");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 1 note");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    await page.route("**/drawing.svg?round=1", async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect id="late" width="1" height="1"/></svg>' });
    });
    await page.click("#rounds >> text=Round 1");
    await page.click("#rounds >> text=Now");
    await page.waitForTimeout(800);
    expect(await page.locator("#sheet #late").count()).toBe(0);
    expect(await page.locator("#sheet svg #front").count()).toBe(1);
  }, 30000);

  it("an attached image can be removed", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("see this");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 1 note");
    const r = await fetch(`${base}/api/designs/tee/notes/n1/images`, { method: "POST", headers: { "content-type": "image/png" }, body: png(40, 40) });
    expect(r.status).toBe(201);
    await expect.poll(() => page.locator(".note-images img").count()).toBe(1);
    await page.click(".note-image-remove");
    await expect.poll(() => page.locator(".note-images img").count()).toBe(0);
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0].images).toEqual(["feedback/n1-area.png"]);
  }, 30000);

  it("a blank note stays behind when the rest are sent", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    await page.keyboard.type("hem too long");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 1 note");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    expect(await page.locator('.note[data-status="draft"]').count()).toBe(1);
    expect(await page.locator("#sentText").textContent()).toContain("1 blank note left as a draft");
  }, 30000);

  it("Mark all done closes every answered note", async () => {
    await open("tee");
    const dir = join(root, "tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("first");
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    await page.keyboard.type("second");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 2 notes");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(2);

    updateFeedback(dir, (f) => reply(f, "n1", { text: "Done." }, new Date().toISOString()));
    await expect.poll(() => page.locator('.note[data-status="answered"]').count()).toBe(1);
    // A single note has its own button.
    expect(await page.locator("text=Mark all done").count()).toBe(0);

    updateFeedback(dir, (f) => reply(f, "n2", { text: "Done." }, new Date().toISOString()));
    await expect.poll(() => page.locator('.note[data-status="answered"]').count()).toBe(2);
    await page.click("text=Mark all done");
    await expect.poll(() => page.locator('.note[data-status="done"]').count()).toBe(2);
    expect(readFeedback(dir).notes.map((n) => n.status)).toEqual(["done", "done"]);
    expect(await page.locator("text=Mark all done").count()).toBe(0);
  }, 30000);

  it("drag marks an area, and a reply elsewhere doesn't disturb typing", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("first");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);

    const b = await onFront(0.45, 0.55);
    const c = await onFront(0.7, 0.75);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    expect(readFeedback(join(root, "tee")).notes[1].target.kind).toBe("box");
    await page.keyboard.type("second, half wr");
    updateFeedback(join(root, "tee"), (f) => reply(f, "n1", { text: "Fixed." }, new Date().toISOString()));
    await expect.poll(() => page.locator('.note[data-status="answered"]').count(), { interval: 20 }).toBe(1);
    await page.keyboard.type("itten");
    const draft = page.locator('.note textarea[data-id="n2"]');
    expect(await draft.inputValue()).toBe("second, half written");
    expect(await draft.evaluate((el) => el === el.ownerDocument.activeElement)).toBe(true);
  }, 30000);

  async function sendAndReply(): Promise<void> {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("hem too long");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    expect(await page.locator(".compare").count()).toBe(0);
    updateFeedback(join(root, "tee"), (f) => reply(f, "n1", { text: "Shortened." }, new Date().toISOString()));
    await expect.poll(() => page.locator(".compare").count()).toBe(1);
  }

  it("a replied note can be compared with the drawing as it was sent", async () => {
    await sendAndReply();
    expect(await page.locator('.compare [aria-pressed="true"]').textContent()).toBe("Now");
    await page.click(".compare >> text=As sent");
    await expect.poll(() => page.locator(".note-thumb image").count()).toBe(1);
    expect(await page.locator(".note-thumb image").getAttribute("href")).toMatch(/^blob:/);
    expect(await page.locator(".note-thumb use").count()).toBe(0);
    await page.click(".compare >> text=Now");
    await expect.poll(() => page.locator(".note-thumb use").count()).toBe(1);
    expect(await page.locator(".note-thumb image").count()).toBe(0);
  }, 30000);

  it("comparing says so when the round's drawing is gone", async () => {
    await sendAndReply();
    rmSync(join(root, "tee", "feedback", "round-1.svg"));
    await page.click(".compare >> text=As sent");
    await expect.poll(() => page.locator("#status").textContent()).toBe("Round 1's drawing is missing, so there is nothing to compare.");
    await expect.poll(() => page.locator('.compare [aria-pressed="true"]').textContent()).toBe("Now");
  }, 30000);

  it("a plain image can be pinned anywhere", async () => {
    await open("board");
    const box = (await page.locator("#sheet svg").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    expect(await page.locator(".note-where").first().textContent()).toContain("Point on the drawing");
    const target = readFeedback(join(root, "board")).notes[0].target;
    expect(target).toMatchObject({ kind: "point", view: "sheet", parts: [] });
    if (target.kind !== "point") throw new Error("expected a point");
    expect(target.at[0]).toBeGreaterThan(190);
    expect(target.at[0]).toBeLessThan(210);
    expect(target.at[1]).toBeGreaterThan(290);
    expect(target.at[1]).toBeLessThan(310);
    // The click area is scaled to the sheet: 800 wide instead of 420.
    expect(target.size?.[0]).toBeCloseTo(53.33, 1);
    await page.keyboard.type("crop this");
    const report = await (await fetch(`${base}/api/designs/board/report`)).text();
    await expect.poll(async () => (await (await fetch(`${base}/api/designs/board/report`)).text()).includes("crop this")).toBe(true);
    expect(report).toContain('viewBox="0 0 800 600"');
  }, 30000);

  it("zoomed in, a click captures a smaller area", async () => {
    await open("tee");
    await page.click("#zoomIn");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    const target = readFeedback(join(root, "tee")).notes[0].target;
    if (target.kind !== "point") throw new Error("expected a point");
    expect(target.size?.[0]).toBeCloseTo(18.67, 1);
    expect(target.size?.[1]).toBeCloseTo(13.33, 1);
  }, 30000);

  it("Delete removes the note picked on the drawing, and Undo puts it back", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("hem too long");
    // Delete while typing edits the text; it takes a click on the bubble to pick the note.
    await page.keyboard.press("Delete");
    expect(await page.locator(".note").count()).toBe(1);
    await page.locator(".review-pin .head").click();
    await page.keyboard.press("Delete");
    await expect.poll(() => page.locator(".note").count()).toBe(0);
    expect(await page.locator(".review-pin").count()).toBe(0);
    await expect.poll(() => readFeedback(join(root, "tee")).notes.length).toBe(0);
    await page.click("text=Undo");
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("hem too long");

    // A note that has been sent stays, and the page says why.
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    await page.locator(".review-pin .head").click();
    await page.keyboard.press("Delete");
    await expect.poll(() => page.locator("#status").textContent()).toContain("has been sent, so it stays");
    expect(readFeedback(join(root, "tee")).notes.length).toBe(1);
  }, 30000);

  it("Enter finishes a note and Ctrl+Enter sends the round", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("one");
    await page.keyboard.press("Enter");
    const first = page.locator('.note textarea[data-id="n1"]');
    expect(await first.evaluate((el) => el === el.ownerDocument.activeElement)).toBe(false);
    expect(await first.inputValue()).toBe("one");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("one");
    expect(readFeedback(join(root, "tee")).rounds).toEqual([]);

    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    await page.keyboard.type("two");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("more");
    expect(await page.locator('.note textarea[data-id="n2"]').inputValue()).toBe("two\nmore");
    await page.keyboard.press("Control+Enter");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(2);
    expect(readFeedback(join(root, "tee")).rounds).toHaveLength(1);
    expect(await page.locator(".note-hint").count()).toBe(0);
  }, 30000);

  it("Move puts a draft note somewhere else, and Undo puts it back", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("collar");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("collar");
    const before = readFeedback(join(root, "tee")).notes[0].target;
    // With the Pan tool a click would pan, so Move takes up the Pin tool.
    await page.click("#toolHand");
    await page.click("text=Move");
    expect(await page.locator("#matMessage").textContent()).toBe("Click or drag where note 1 should go. Esc cancels.");
    expect(await page.locator("#toolPin").getAttribute("aria-pressed")).toBe("true");
    const b = await onFront(0.6, 0.6);
    const c = await onFront(0.8, 0.8);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0].target.kind).toBe("box");
    const after = readFeedback(join(root, "tee"));
    expect(after.notes).toHaveLength(1);
    expect(after.notes[0]).toMatchObject({ id: "n1", text: "collar", images: ["feedback/n1-area.png"] });
    expect(await page.locator("#matMessage").isHidden()).toBe(true);
    await page.click("#undo");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0].target).toEqual(before);
  }, 30000);

  it("Escape gives up a move", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("collar");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("collar");
    const before = readFeedback(join(root, "tee")).notes[0].target;
    await page.click("text=Move");
    await page.keyboard.press("Escape");
    expect(await page.locator("#matMessage").isHidden()).toBe(true);
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    expect(readFeedback(join(root, "tee")).notes[0].target).toEqual(before);
  }, 30000);

  it("sending a round gives up an armed move, so the next click pins a new note", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("collar");
    await expect.poll(() => readFeedback(join(root, "tee")).notes[0]?.text).toBe("collar");
    const before = readFeedback(join(root, "tee")).notes[0].target;
    await page.click("text=Move");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    expect(await page.locator("#matMessage").isHidden()).toBe(true);
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => readFeedback(join(root, "tee")).notes).toHaveLength(2);
    expect(readFeedback(join(root, "tee")).notes[0].target).toEqual(before);
    expect(await page.locator("#status").textContent()).toBe("");
  }, 30000);

  /** Pin a draft at a spot on the front view and arm its move. Gives its target. */
  async function armMove(at: [number, number]): Promise<unknown> {
    const a = await onFront(at[0], at[1]);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator('.note[data-status="draft"]').count()).toBe(1);
    await page.keyboard.type("collar");
    await expect.poll(() => readFeedback(join(root, "tee")).notes.at(-1)?.text).toBe("collar");
    await page.locator('.note[data-status="draft"] >> text=Move').click();
    expect(await page.locator("#matMessage").isVisible()).toBe(true);
    return readFeedback(join(root, "tee")).notes.at(-1)!.target;
  }

  it("picking another design gives up an armed move", async () => {
    await open("tee");
    const before = await armMove([0.3, 0.3]);
    await page.selectOption("#designPick", "board");
    await expect.poll(() => page.locator("#designName").textContent()).toBe("board");
    await page.selectOption("#designPick", "tee");
    await expect.poll(() => page.locator("#designName").textContent()).toBe("tee");
    await page.waitForSelector("#sheet svg #front");
    expect(await page.locator("#matMessage").isHidden()).toBe(true);
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => readFeedback(join(root, "tee")).notes).toHaveLength(2);
    expect(readFeedback(join(root, "tee")).notes[0].target).toEqual(before);
  }, 30000);

  it("looking at a round gives up an armed move", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("hem");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    const before = await armMove([0.5, 0.5]);
    await page.click("#rounds >> text=Round 1");
    await expect.poll(() => page.locator("#matMessage").textContent()).toContain("Round 1, as sent");
    await page.click("#rounds >> text=Now");
    await expect.poll(() => page.locator("#matMessage").isHidden()).toBe(true);
    const b = await onFront(0.7, 0.7);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => readFeedback(join(root, "tee")).notes).toHaveLength(3);
    expect(readFeedback(join(root, "tee")).notes[1].target).toEqual(before);
  }, 30000);

  it("a round whose drawing is gone leaves the page as it was", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("hem");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    rmSync(join(root, "tee", "feedback", "round-1.svg"));
    await page.click("#rounds >> text=Round 1");
    await expect.poll(() => page.locator("#status").textContent()).toBe("No round 1.");
    expect(await page.locator('#rounds [aria-pressed="true"]').textContent()).toBe("Now");
    expect(await page.locator("#send").isVisible()).toBe(true);
    const b = await onFront(0.6, 0.6);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    expect(readFeedback(join(root, "tee")).notes).toHaveLength(2);
    expect(await page.locator('#rounds [aria-pressed="true"]').textContent()).toBe("Now");
  }, 30000);

  it("a note can be pinned inside another note's area", async () => {
    await open("tee");
    const a = await onFront(0.3, 0.3);
    const b = await onFront(0.7, 0.7);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("the whole body");
    const mid = await onFront(0.5, 0.5);
    await page.mouse.click(mid.x, mid.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    expect(readFeedback(join(root, "tee")).notes[1].target.kind).toBe("point");
    await page.locator('.review-pin[data-id="n1"] .head').click();
    await expect.poll(() => page.locator('.note[data-id="n1"]').getAttribute("class")).toContain("is-selected");
    expect(await page.locator(".note").count()).toBe(2);
  }, 30000);

  it("the wheel over the drawing zooms in on the spot under the cursor", async () => {
    await open("tee");
    const at = await onFront(0.5, 0.5);
    await page.mouse.move(at.x, at.y);
    const zoomShown = () => page.locator("#zoomFit .zoom-pct").textContent();
    expect(await zoomShown()).toBe(""); // at fit: the fit icon, no number
    await page.mouse.wheel(0, -300);
    await expect.poll(zoomShown).toMatch(/^\d+%$/);
    // The spot under the cursor stays put.
    const after = await onFront(0.5, 0.5);
    expect(Math.abs(after.x - at.x)).toBeLessThan(3);
    expect(Math.abs(after.y - at.y)).toBeLessThan(3);
    await page.mouse.wheel(0, 2000);
    await expect.poll(zoomShown).toBe("");
  }, 30000);

  it("Ctrl+Z takes back the last pin or delete", async () => {
    await open("tee");
    const dir = join(root, "tee");
    const a = await onFront(0.4, 0.4);
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("first");
    const b = await onFront(0.6, 0.7);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => page.locator(".note").count()).toBe(2);
    // Straight after pinning, with nothing typed, Ctrl+Z takes the pin back.
    await page.keyboard.press("Control+z");
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await expect.poll(() => readFeedback(dir).notes.map((n) => n.text)).toEqual(["first"]);

    // Delete the first note, then bring it back with its words.
    await page.locator(".review-pin .head").click();
    await page.keyboard.press("Delete");
    await expect.poll(() => page.locator(".note").count()).toBe(0);
    await page.keyboard.press("Control+z");
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await expect.poll(() => readFeedback(dir).notes.map((n) => n.text)).toEqual(["first"]);

    // In a box with text, Ctrl+Z is the text's own undo and the note stays.
    await page.keyboard.press("Control+z");
    expect(await page.locator(".note").count()).toBe(1);

    // The toolbar buttons do the same, and Redo does again what Undo took back.
    expect(await page.locator("#redo").isDisabled()).toBe(false);
    await page.click("#redo");
    await expect.poll(() => page.locator(".note").count()).toBe(0);
    await page.click("#undo");
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await expect.poll(() => readFeedback(dir).notes.map((n) => n.text)).toEqual(["first"]);
    // A new action leaves nothing to redo.
    await page.click("#redo");
    await expect.poll(() => page.locator(".note").count()).toBe(0);
    const c = await onFront(0.5, 0.5);
    await page.mouse.click(c.x, c.y);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    expect(await page.locator("#redo").isDisabled()).toBe(true);
    expect(await page.locator("#undo").isDisabled()).toBe(false);
  }, 30000);

  it("settings open from the name, keep their keys to themselves, last a reload and carry to the report", async () => {
    await open("tee");
    const root = page.locator("html");
    await page.click("#settingsOpen");
    await expect.poll(() => page.locator("#settings").isVisible()).toBe(true);
    await page.click('#settings [data-setting="tint"] [data-value="green"]');
    await page.click('#settings [data-setting="theme"] [data-value="dark"]');
    expect(await root.getAttribute("data-tint")).toBe("green");
    expect(await root.getAttribute("data-theme")).toBe("dark");
    expect(await page.locator('[data-value="green"]').getAttribute("aria-checked")).toBe("true");
    // "A" in settings doesn't hide the annotations; Space presses the focused option; Escape closes.
    await page.focus('#settings [data-setting="size"] [data-value="large"]');
    await page.keyboard.press("a");
    expect(await page.locator("#toolMarks").getAttribute("aria-pressed")).toBe("false");
    await page.keyboard.press(" ");
    expect(await root.getAttribute("data-size")).toBe("large");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("#settings").isVisible()).toBe(false);

    await page.reload();
    await page.waitForSelector("#sheet svg");
    expect(await root.getAttribute("data-tint")).toBe("green");
    expect(await root.getAttribute("data-theme")).toBe("dark");

    const [report] = await Promise.all([page.waitForEvent("popup"), page.click("#report")]);
    await report.waitForURL(/\/report/);
    await report.waitForLoadState();
    expect(new URL(report.url()).searchParams.get("colour")).toBe("green");
    expect(await report.locator("html").getAttribute("data-tint")).toBe("green");
    expect(await report.locator("html").getAttribute("data-theme")).toBe("dark");
    await report.close();
  }, 30000);

  it("the report leads back to the design it came from", async () => {
    // "tee" is not the first design, so landing on it shows the link carried its name.
    await page.goto(`${base}/api/designs/tee/report`);
    await page.getByRole("link", { name: "Back to the drawing" }).click();
    await page.waitForSelector("#sheet svg");
    await expect.poll(() => page.locator("#designName").textContent()).toBe("tee");
    expect(new URL(page.url()).search).toBe("");
  }, 30000);

  it("a drawing can't run script in the report or on its own", async () => {
    mkdirSync(join(root, "evil"));
    writeFileSync(
      join(root, "evil", "sketch.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect width="420" height="297" fill="#eee"/>' +
        '<foreignObject width="10" height="10"><iframe xmlns="http://www.w3.org/1999/xhtml" srcdoc="&lt;script&gt;parent.document.title=\'PWNED\'&lt;/script&gt;"></iframe></foreignObject>' +
        "<image href=\"nope.png\" onerror=document.title='PWNED' /></svg>",
    );
    await page.goto(`${base}/api/designs/evil/report`);
    await page.waitForTimeout(500);
    expect(await page.title()).toBe("evil review report");
    // The one script the report does carry still runs: the print button.
    await page.evaluate('window.print = () => { document.title = "printed"; }');
    await page.click("#rp-print");
    expect(await page.title()).toBe("printed");
    // A round's snapshot is served as the file is, so only the sandbox stands between it and the page's origin.
    mkdirSync(join(root, "evil", "feedback"));
    writeFileSync(
      join(root, "evil", "feedback", "round-1.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>document.documentElement.setAttribute("data-pwned", "1")</script></svg>',
    );
    await page.goto(`${base}/api/designs/evil/files/feedback/round-1.svg`);
    await page.waitForTimeout(500);
    expect(await page.locator("svg[data-pwned]").count()).toBe(0);
  }, 30000);

  it("a link in a drawing goes nowhere", async () => {
    mkdirSync(join(root, "link"));
    writeFileSync(
      join(root, "link", "sketch.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 420 297">' +
        '<a href="java&#9;script:document.title=\'PWNED\'"><rect width="420" height="297" fill="#eee"/></a>' +
        '<a xlink:href="/elsewhere"><rect x="10" y="10" width="5" height="5"/></a>' +
        '<iframe xmlns="http://www.w3.org/1999/xhtml" src="/elsewhere"></iframe></svg>',
    );
    await open("link");
    expect(await page.locator("#sheet a").count()).toBe(2);
    expect(await page.locator("#sheet a[href]").count()).toBe(0);
    expect(await page.locator("#sheet a").evaluateAll((els) => els.filter((a) => a.hasAttributeNS("http://www.w3.org/1999/xlink", "href")).length)).toBe(0);
    expect(await page.locator("#sheet iframe").count()).toBe(0);
    const box = (await page.locator("#sheet svg").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await expect.poll(() => page.locator(".note").count()).toBe(1);
    await page.keyboard.type("logo");
    await expect.poll(() => page.locator("#send").textContent()).toBe("Send 1 note");
    await page.click("#send");
    await expect.poll(() => page.locator('.note[data-status="sent"]').count()).toBe(1);
    await page.click("#rounds >> text=Round 1");
    await expect.poll(() => page.locator("#matMessage").textContent()).toContain("Round 1, as sent");
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await page.title()).toBe("link review");
  }, 30000);

  it("a drawing can't send the report to another page", async () => {
    mkdirSync(join(root, "away", "feedback"), { recursive: true });
    writeFileSync(
      join(root, "away", "sketch.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect width="420" height="297" fill="#eee"/>' +
        '<meta http-equiv="refresh" content="0;url=/api/designs/away/files/feedback/x.html"/></svg>',
    );
    writeFileSync(join(root, "away", "feedback", "x.html"), "<script>document.title = 'PWNED'</script>");
    const report = `${base}/api/designs/away/report`;
    await page.goto(report);
    await page.waitForTimeout(800);
    expect(page.url()).toBe(report);
    expect(await page.title()).toBe("away review report");
  }, 30000);
});
