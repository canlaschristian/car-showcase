/**
 * Measures how quickly the car answers a choice in the configurator, in Edge on the graphics card (milestone 7 of
 * PLAN.md: "The car starts to change within 100 ms of a click; a rim seen for the first time may take a second").
 * For each click it gives the time until the engine drew its first new picture, for a paint until the paint had
 * another colour, and for rims until they stood on the wheels: the first time they come as a file of their own, the
 * second time from the browser's memory. A frame of the page reads the state that the engine's last frame left, so
 * each time can be one frame of the screen too long, never too short.
 *
 *   node e2e/measure-choices.mjs [site] [high|low]
 *
 * Without a site it measures http://localhost:4200, and without a level both levels. Measure a production build:
 * Angular's development mode adds work to every frame. Each level gets a fresh browser, as a first visit has. The
 * window fills the screen that it opens on. Leave the mouse and the keys alone for the minute that it runs.
 */
import { chromium } from "@playwright/test";

const [site = "http://localhost:4200", level] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const levels = level ? [level] : ["high", "low"];
const SLUG = "porsche-911-turbo-1975";
const RIM = "rims/mesh/v1/rim.glb";

/** The choices in the order that a visitor makes them: the group, and the name of the option or of the switch. */
const CHOICES = [
  ["paint", "Lagoon blue"],
  ["paint", "Signal red"],
  ["finish", "Matte"],
  ["finish", "Gloss"],
  ["rims", "Mesh"],
  ["rims", "Original"],
  ["rims", "Mesh"],
  ["rims", "Original"],
  ["caliper", "Red"],
  ["caliper", "Black"],
  ["headlights", "Headlights"],
  ["headlights", "Headlights"],
  ["taillights", "Tail lights"],
  ["taillights", "Tail lights"],
  ["accent", "Amber"],
  ["accent", "White"],
  ["wall", "Stripes"],
  ["wall", "Match the paint"],
];

/** Notes every frame of the screen: its time, the engine's count of drawn pictures, the paint and the models. */
function record() {
  const frames = [];
  window.__measured = { frames, marks: [] };
  const note = (t) => {
    const state = window.__showroom;
    if (state) {
      frames.push({
        t,
        drawn: state.frames,
        paint: state.colors["porsche-911-turbo-1975"]?.Body_Paint,
        models: state.models.join(" "),
      });
    }
    requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
}

/** Clicks an option as a mouse does: on the label around its radio button, or on its switch. */
function choose([group, name, mark]) {
  const words = (element) => element.textContent.replace(/\s+/g, " ").trim().split(" + ")[0];
  const radio = [...document.querySelectorAll(`input[name="${group}"]`)].find(
    (input) => words(input.closest("label")) === name,
  );
  const target =
    radio?.closest("label") ??
    [...document.querySelectorAll("button[role=switch]")].find((button) => words(button.querySelector(".label")) === name);
  if (!target) {
    return false;
  }
  window.__measured.marks.push({ name: mark, t: performance.now() });
  target.click();
  return true;
}

/** Waits until the engine stands at its place and has drawn nothing for a while. */
async function rest(page, quietMs = 1000) {
  let last = "";
  let since = Date.now();
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    const state = await page.evaluate(() => {
      const s = window.__showroom;
      return s ? JSON.stringify([s.arrived, s.frames, s.models]) : "";
    });
    if (state !== last) {
      last = state;
      since = Date.now();
    } else if (state.startsWith("[true") && Date.now() - since >= quietMs) {
      return;
    }
    await page.waitForTimeout(100);
  }
  throw new Error(`The engine did not come to rest: ${last}`);
}

const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const ms = (value) => (value === undefined ? "" : `${value.toFixed(0)} ms`);

/** What one click did, from the frames between it and the next click. */
function analyse(frames, from, to) {
  const before = frames.filter((frame) => frame.t < from).at(-1);
  const run = frames.filter((frame) => frame.t >= from && frame.t < to);
  const after = (found) => {
    const frame = run.find(found);
    return frame && frame.t - from;
  };
  return {
    drawn: after((frame) => frame.drawn > before.drawn),
    paint: after((frame) => frame.paint !== before.paint),
    rim: after((frame) => frame.models.includes(RIM) !== before.models.includes(RIM)),
  };
}

for (const level of levels) {
  // A browser of its own for each level: one that has drawn something before has already compiled its shaders. It gets
  // an empty profile, because the windows of browser.newContext() show a late frame that no visitor sees (as
  // measure-bench.mjs says).
  const context = await chromium.launchPersistentContext("", { channel: "msedge", headless: false, viewport: null });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The whole screen, as F11 gives it.
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
  await page.goto(`${site}/cars/${SLUG}/configure?v=three-quarter&quality=${level}`);
  await page.waitForFunction(() => window.__showroom?.arrived === true, null, { timeout: 60_000 });
  await rest(page, 2000);
  await page.evaluate(record);
  // A second of a picture that stands still gives the speed of the screen.
  await page.waitForTimeout(1000);

  const seen = new Map();
  for (const [group, name] of CHOICES) {
    const times = (seen.get(`${group} ${name}`) ?? 0) + 1;
    seen.set(`${group} ${name}`, times);
    const mark = `${group} ${name}${group === "rims" && name === "Mesh" ? (times === 1 ? ", first time" : ", again") : ""}`;
    if (!(await page.evaluate(choose, [group, name, mark]))) {
      throw new Error(`Nothing to click for "${mark}"`);
    }
    await page.waitForTimeout(300);
    await rest(page);
  }

  const { frames, marks } = await page.evaluate(() => window.__measured);
  const still = frames.filter((frame) => frame.t < marks[0].t);
  const refresh = middle(still.slice(1).map((frame, k) => frame.t - still[k].t));
  const screen = await page.evaluate(
    () => `${innerWidth} × ${innerHeight} at ${devicePixelRatio}, level ${window.__showroom.quality}`,
  );
  console.log(`\n${site} on ${level}: ${screen}, screen ${(1000 / refresh).toFixed(1)} Hz (${refresh.toFixed(2)} ms)`);
  console.log("  choice                          first picture  paint changed  rims on the wheels");
  marks.forEach((mark, k) => {
    const result = analyse(frames, mark.t, marks[k + 1]?.t ?? Infinity);
    const rims = mark.name.startsWith("rims") ? ms(result.rim) : "";
    const paint = mark.name.startsWith("paint") ? ms(result.paint) : "";
    console.log(
      `  ${mark.name.padEnd(30)} ${ms(result.drawn).padStart(14)} ${paint.padStart(14)} ${rims.padStart(19)}`,
    );
  });
  if (errors.length > 0) {
    console.log(`  errors on the page: ${errors.join("; ")}`);
  }
  await context.close();
}
