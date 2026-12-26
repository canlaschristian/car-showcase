/**
 * Takes the moving picture at the top of README.md, docs/pictures/paint.gif: a visitor tries the five paints of the
 * Porsche, and the light wall behind it follows each. It ends as it begins, so it can run on and on.
 *
 *   node e2e/paint-picture.mjs [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web). Edge draws it on the graphics card, without a
 * window. The page's clock goes on by the same step for each picture, so the film runs as fast as the page does,
 * however long a picture takes to save. It is a GIF, because GitHub lets a reader stop a GIF, and no other moving
 * picture.
 */
import { mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// The pipeline of the models has the library for pictures.
const sharp = createRequire(new URL("../assets/pipeline/package.json", import.meta.url))("sharp");

const [site = "http://localhost:4200"] = process.argv.slice(2);
const folder = new URL("../docs/pictures/", import.meta.url);
const file = fileURLToPath(new URL("paint.gif", folder));

/** The car's own paint first. */
const PAINTS = ["Signal red", "Lagoon blue", "Viper green", "Paper white", "Night black"];
/** The page's time from one picture to the next, from one click to the next, and how long the pointer is on its way. */
const STEP_MS = 60;
const TURN_MS = 1800;
const WAY_MS = 540;
/** The film begins this long after the first click, when the car is red all over. */
const START_MS = 960;
/** The window, and the width of the film. */
const VIEW = { width: 1280, height: 720 };
const WIDTH = 960;

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: VIEW });
// The panel shows the prices of the catalogue file, whether the API runs or not.
await page.route("**/api/**", (route) => route.abort());
await page.clock.install();
await page.goto(`${site}/cars/porsche-911-turbo-1975/configure?quality=high`);

/** Waits until every model is there and the engine draws no more frames. */
async function rest() {
  let last = -1;
  await page.waitForFunction(() => window.__showroom?.arrived && window.__showroom.waiting === 0);
  for (;;) {
    const frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) return;
    last = frames;
    await page.waitForTimeout(1000);
  }
}
await rest();

/** A place at the right end of each colour. From there the pointer hangs down beside the name, and not over it. */
const swatches = [];
for (const name of PAINTS) {
  const { x, y, width, height } = await page
    .locator("label", { has: page.getByRole("radio", { name }) })
    .locator(".look")
    .boundingBox();
  swatches.push([x + width * 0.85, y + height / 2]);
}

// A picture of a page does not show the mouse, so the page gets one.
await page.evaluate(() => {
  const pointer = document.createElement("div");
  pointer.id = "pointer";
  pointer.style.cssText = "position: fixed; z-index: 9; left: 0; top: 0; pointer-events: none; line-height: 0";
  pointer.innerHTML =
    '<svg width="22" height="32" viewBox="0 0 11 16"><path d="M.5.8v12.4l2.9-2.7 1.8 4.5 2.1-.9-1.8-4.3h4z" ' +
    'fill="#fff" stroke="#000" stroke-width=".9" stroke-linejoin="round"/></svg>';
  document.body.append(pointer);
});
async function point(x, y) {
  await page.mouse.move(x, y);
  await page.evaluate((place) => {
    document.querySelector("#pointer").style.transform = `translate(${place})`;
  }, `${x}px, ${y}px`);
}

/** Lets the page's time and its CSS motions go on by one step. */
async function pass() {
  await page.clock.runFor(STEP_MS);
  await page.evaluate((ms) => {
    for (const motion of document.getAnimations()) {
      // A motion that follows a scroll bar has no time (styles/_goes-on.scss).
      if (motion.timeline !== document.timeline) continue;
      motion.pause();
      motion.currentTime += ms;
      if (motion.currentTime >= motion.effect.getComputedTiming().endTime) motion.finish();
    }
  }, STEP_MS);
}

const devtools = await page.context().newCDPSession(page);
/** The page as it stands, small. */
async function picture() {
  const { data } = await devtools.send("Page.captureScreenshot", { optimizeForSpeed: true });
  return sharp(Buffer.from(data, "base64")).resize(WIDTH).png({ compressionLevel: 1 }).toBuffer();
}

// The last paint stands before the first click, as it will when the film runs again.
await point(...swatches.at(-1));
await page.mouse.click(...swatches.at(-1));
await rest();
// The drawing of the hint moves for a few seconds and then stands still, as it does at the end of the film.
await page.evaluate(() => {
  const moves = document.getAnimations().filter(({ timeline }) => timeline === document.timeline);
  return Promise.all(moves.map(({ finished }) => finished)).then(() => undefined);
});
await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));

const ease = (t) => t * t * (3 - 2 * t);
const pictures = [];
await point(...swatches[0]);
for (const [k, here] of swatches.entries()) {
  await page.mouse.click(...here);
  const next = swatches[(k + 1) % swatches.length];
  for (let t = STEP_MS; t <= TURN_MS; t += STEP_MS) {
    const way = ease(Math.max(0, (t - TURN_MS + WAY_MS) / WAY_MS));
    await point(...here.map((at, axis) => at + (next[axis] - at) * way));
    await pass();
    pictures.push(await picture());
  }
}
const { problems, quality } = await page.evaluate(() => window.__showroom);
await browser.close();
if (quality !== "high" || problems.length > 0) {
  throw new Error(`The picture is not whole: ${JSON.stringify({ quality, problems })}`);
}

pictures.push(...pictures.splice(0, START_MS / STEP_MS));
mkdirSync(folder, { recursive: true });
await sharp(pictures, { join: { animated: true } })
  // A difference of 4 in 255 between two pictures counts as none, which makes the file less than half as large.
  .gif({ delay: pictures.map(() => STEP_MS), dither: 0.5, interFrameMaxError: 4 })
  .toFile(file);
console.log(`${file}: ${(pictures.length * STEP_MS) / 1000} s, ${(statSync(file).size / 1e6).toFixed(1)} MB`);
