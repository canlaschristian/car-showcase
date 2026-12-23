/**
 * Plays the tour of /?bench in Edge on the graphics card and prints its report (section 3.6 of PLAN.md): the street,
 * the opening, every view of every car and the hall again, with the median, the slowest 5% and the worst frame.
 *
 *   node e2e/measure-bench.mjs [site] [high|medium|low] [--runs=3]
 *
 * Without a site it measures http://localhost:4201, where CLAUDE.md says to serve a production build: the development
 * build adds work to every frame. Without a level it plays High. A run takes about a minute. Each gets a fresh browser,
 * as a first visit has, whose window fills the screen that it opens on. Leave the mouse and the keys alone meanwhile,
 * and close every other program that uses the graphics card, such as a game.
 *
 * The browser gets an empty profile, a folder of its own, because every visitor's browser has one. Without it, as
 * Playwright usually starts it, Edge has yet to prepare the shader for a moving layer when the camera flies to the
 * Lancia, and shows one frame of 28 to 33 ms there that says nothing about this page (docs/performance.md, "Tours").
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [site = "http://localhost:4201", level = "high"] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const runs = Number(process.argv.find((arg) => arg.startsWith("--runs="))?.slice("--runs=".length) ?? 1);

for (let run = 1; run <= runs; run++) {
  const profile = await mkdtemp(join(tmpdir(), "longhall-bench-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "msedge",
    headless: false,
    viewport: null,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The whole screen, as F11 gives it.
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
  await page.goto(`${site}/?bench&quality=${level}`);
  const report = page.locator("app-bench pre");
  await report.waitFor({ timeout: 300_000 });
  console.log(`\n${site} on ${level}, run ${run} of ${runs}\n${await report.textContent()}`);
  if (errors.length > 0) {
    console.log(`Errors on the page: ${errors.join("; ")}`);
  }
  await context.close();
  // Edge may write into it for a moment after its window has gone.
  await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
