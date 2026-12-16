#!/usr/bin/env node
/**
 * Records the Noota product demo video from the real frontend, with the Tauri
 * backend replaced by scripts/demo-video/mock.js (fake pages, files and AI).
 *
 *   node scripts/demo-video/record.mjs [outDir]
 *
 * Needs: patchright (found via PATCHRIGHT_DIR or the CodeGPT extension), ffmpeg.
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const OUT = path.resolve(process.argv[2] || "/tmp/noota-demo");
const FRAMES = path.join(OUT, "frames");
const PORT = 1431;
const W = 1280;
const H = 800;

const PATCH_DIRS = [
  process.env.PATCHRIGHT_DIR,
  "/Users/rkurnwn/.cursor/extensions/danielsanmedium.dscodegpt-3.24.89-universal/standalone/",
].filter(Boolean);

function loadPatchright() {
  for (const dir of PATCH_DIRS) {
    try {
      return createRequire(path.join(dir, "x.js"))("patchright");
    } catch {
      /* try next */
    }
  }
  throw new Error("patchright not found; set PATCHRIGHT_DIR");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHttp(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not yet */
    }
    await sleep(500);
  }
  throw new Error(`dev server did not start: ${url}`);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });

const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
  cwd: ROOT,
  stdio: "ignore",
});
const stopVite = () => {
  try {
    vite.kill("SIGTERM");
  } catch {
    /* ignore */
  }
};
process.on("exit", stopVite);

let browser;
let page;
try {
  await waitHttp(`http://127.0.0.1:${PORT}/`);
  const { chromium } = loadPatchright();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
    args: ["--headless=new"],
  });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
    colorScheme: "light",
  });

  await context.route("https://assets.noota.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\//, "");
    const file = path.join(HERE, "assets", name);
    if (fs.existsSync(file)) {
      return route.fulfill({
        path: file,
        headers: { "access-control-allow-origin": "*" },
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      body: "",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await context.addInitScript({ path: path.join(HERE, "mock.js") });

  page = await context.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log("[console.error]", m.text());
  });

  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForSelector(".bn-editor");
  await page.waitForTimeout(800);

  // ---- screencast capture -------------------------------------------------
  const cdp = await context.newCDPSession(page);
  const stamps = [];
  let n = 0;
  cdp.on("Page.screencastFrame", async (f) => {
    const idx = n++;
    fs.writeFileSync(
      path.join(FRAMES, `${String(idx).padStart(5, "0")}.jpg`),
      Buffer.from(f.data, "base64"),
    );
    stamps.push(f.metadata.timestamp);
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: W,
    maxHeight: H,
    everyNthFrame: 1,
  });

  // ---- helpers ------------------------------------------------------------
  let cur = { x: W / 2, y: H / 2 };
  await page.mouse.move(cur.x, cur.y);

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  async function glide(x, y, ms = 700) {
    ms = Math.round(ms * 0.75);
    const steps = Math.max(10, Math.round(ms / 16));
    const from = cur;
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      await page.mouse.move(from.x + (x - from.x) * t, from.y + (y - from.y) * t);
      await sleep(ms / steps);
    }
    cur = { x, y };
  }
  async function pointOf(loc, where = "center") {
    const b = await loc.first().boundingBox();
    if (!b) throw new Error("no box for locator");
    if (where === "end") return { x: b.x + b.width - 8, y: b.y + b.height / 2 };
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }
  async function click(loc, { where = "center", ms = 700, count = 1 } = {}) {
    const p = await pointOf(loc, where);
    await glide(p.x, p.y, ms);
    await sleep(120);
    await page.mouse.click(p.x, p.y, { clickCount: count });
    await sleep(160);
  }
  const type = (text, delay = 55) => page.keyboard.type(text, { delay });
  const hold = (ms) => sleep(ms * 0.7);
  fs.mkdirSync(path.join(OUT, "stills"), { recursive: true });
  const still = (name) =>
    page.screenshot({
      path: path.join(OUT, "stills", `${name}.jpg`),
      type: "jpeg",
      quality: 90,
    });

  // ---- 1. slash menu + table of contents ----------------------------------
  await hold(1400);
  await still("poster");
  const intro = page.locator(".bn-block-content", { hasText: "Everything for the v1 launch" });
  await click(intro, { where: "end" });
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await hold(250);
  await type("/table of", 80);
  await hold(1100);
  await page.keyboard.press("Enter");
  await hold(900);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -120);
    await sleep(40);
  }
  await hold(800);
  await still("editor-toc");
  await click(page.locator(".toc-item", { hasText: "Launch checklist" }), { ms: 800 });
  await hold(1500);

  // ---- 2. find in page ----------------------------------------------------
  await page.keyboard.press("Meta+f");
  await hold(350);
  await type("launch", 110);
  await hold(1000);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Enter");
    await hold(750);
  }
  await still("editor-find");
  await page.keyboard.press("Escape");
  await hold(500);

  // ---- 3. AI: fix writing -------------------------------------------------
  const messy = page.locator(".bn-block-content", { hasText: "we should freeze features" });
  await messy.scrollIntoViewIfNeeded();
  await hold(300);
  await click(messy, { where: "center", count: 3, ms: 800 });
  await hold(900);
  await click(page.getByRole("button", { name: /AI/ }).first(), { ms: 700 });
  await hold(900);
  await still("ai-menu");
  await click(page.getByText("Fix writing", { exact: true }), { ms: 600 });
  await page.waitForFunction(
    () => !!document.querySelector(".ai-chip-saved"),
    undefined,
    { timeout: 20000 },
  );
  await hold(1600);

  // ---- 4. Files library ---------------------------------------------------
  await click(page.locator(".nav-btn", { hasText: "Files" }), { ms: 900 });
  await page.waitForSelector(".files-panel");
  await hold(1500);
  const chooser = page.waitForEvent("filechooser");
  await click(page.locator(".files-upload"), { ms: 800 });
  const fc = await chooser;
  await fc.setFiles({
    name: "IMG_4021.jpg",
    mimeType: "image/jpeg",
    buffer: fs.readFileSync(path.join(HERE, "assets", "IMG_4021.jpg")),
  });
  await page.waitForSelector(".file-name:has-text('violet pink gradient')", {
    timeout: 20000,
  });
  await hold(1500);
  await click(page.locator(".file-card", { hasText: "violet pink gradient" }), { ms: 800 });
  await hold(1600);
  await still("files");
  await click(page.locator(".files-detail .primary"), { ms: 900 });
  await page.waitForSelector(".ai-chip-saved", { timeout: 8000 });
  await hold(1300);
  await click(page.locator(".files-top .layout-btn"), { ms: 800 });
  await hold(700);

  // show the inserted image at the end of the page
  await glide(W * 0.62, H * 0.55, 600);
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 160);
    await sleep(60);
  }
  await hold(1600);

  // ---- 5. page menu: PDF & print, AI assistant ----------------------------
  await click(page.locator("button.more"), { ms: 900 });
  await hold(1200);
  await still("page-menu");
  await click(page.locator(".page-menu button", { hasText: "PDF & print" }), { ms: 700 });
  await hold(2200);
  await still("pdf-panel");
  await click(page.locator(".page-menu .back"), { ms: 700 });
  await hold(500);
  await click(page.locator(".page-menu button", { hasText: "AI assistant" }), { ms: 700 });
  await hold(2400);
  await still("ai-panel");
  await glide(W * 0.45, H * 0.5, 700);
  await page.mouse.click(W * 0.45, H * 0.5);
  await hold(1800);

  await cdp.send("Page.stopScreencast");
  await hold(200);
  await browser.close();
  browser = null;

  // ---- encode -------------------------------------------------------------
  const list = [];
  for (let i = 0; i < stamps.length; i++) {
    const dur = i < stamps.length - 1 ? stamps[i + 1] - stamps[i] : 1.2;
    list.push(`file '${path.join(FRAMES, `${String(i).padStart(5, "0")}.jpg`)}'`);
    list.push(`duration ${Math.max(0.001, dur).toFixed(4)}`);
  }
  list.push(`file '${path.join(FRAMES, `${String(stamps.length - 1).padStart(5, "0")}.jpg`)}'`);
  fs.writeFileSync(path.join(OUT, "frames.txt"), list.join("\n"));
  console.log(`frames: ${stamps.length}, span: ${(stamps.at(-1) - stamps[0]).toFixed(1)}s`);

  const run = (args) => {
    const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: "inherit" });
    if (r.status !== 0) throw new Error("ffmpeg failed");
  };
  const input = ["-f", "concat", "-safe", "0", "-i", path.join(OUT, "frames.txt")];
  run([...input, "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-preset", "slow", "-movflags", "+faststart", path.join(OUT, "demo.mp4")]);
  run([...input, "-vf", "fps=30,format=yuv420p", "-c:v", "libvpx-vp9", "-crf", "33", "-b:v", "0", "-row-mt", "1", path.join(OUT, "demo.webm")]);
  console.log("wrote", OUT);
} catch (err) {
  if (page) await page.screenshot({ path: path.join(OUT, "error.png") }).catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  stopVite();
}
