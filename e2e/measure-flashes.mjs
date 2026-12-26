/**
 * Counts the flashes of a move of the camera, as the rule about flashing light does (WCAG 2.3.1, Three Flashes or Below
 * Threshold).
 *
 *   node e2e/measure-flashes.mjs [opening|walk|flights] [site]
 *
 * It counts the opening by default, on http://localhost:4200. "walk" holds the arrow key in the hall, and "flights" flies
 * from each car to each other one. The script moves the picture on by hand, 60 times for each second, so a slow computer
 * counts the same as a quick one. It draws in Edge on the graphics card and takes about half a minute, for the 20 flights
 * four minutes.
 *
 * A flash is a pair of opposing changes of the relative luminance by 0.1 or more, where the darker of both is below 0.8.
 * More than three of them within a second are too many, if they fill more than a quarter of any field of 341 × 256 px,
 * which is what somebody sees at one look. How to count a picture that moves the rule does not say. So there are two
 * numbers, and the tools of auditors lie between them:
 *
 * - The flashes of a whole field: how often its mean light changes, the most in any second.
 * - The largest part of a field whose points each flash more than three times in the same second. This is the strictest
 *   reading: brick that moves past counts too, although each stone of it is dark while the next one is bright.
 */
import { readdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [move = "opening", site = "http://localhost:4200"] = process.argv.slice(2);
const cars = readdirSync("api/src/Showroom.Api/Data/Seed/cars").map((file) => file.replace(".json", ""));
/** For each move where it begins, for how many seconds it counts, what starts it, and where the camera is then. */
const MOVES = {
  // Until the camera has landed. The light walls then fade up one by one, each once.
  opening: [{ from: "/", seconds: 6, click: "app-entrance a.button", ends: "hall" }],
  walk: [{ from: "/hall", seconds: 7, holds: "ArrowRight", ends: "hall" }],
  flights: cars.flatMap((from) =>
    cars
      .filter((to) => to !== from)
      .map((to) => ({ from: `/cars/${from}`, seconds: 2.5, click: `a[href="/cars/${to}"]`, ends: "at-car" })),
  ),
}[move];
const SCREENS = [
  { name: "1366 × 768", viewport: { width: 1366, height: 768 } },
  { name: "1920 × 1080", viewport: { width: 1920, height: 1080 } },
  { name: "390 × 664, a phone", viewport: { width: 390, height: 664 } },
];

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
let kept = true;
for (const { name, viewport } of SCREENS) {
  const counts = [];
  for (const way of MOVES) {
    counts.push(await countOn(viewport, way));
  }
  const worst = (what) => counts.reduce((a, b) => (b[what].most > a[what].most ? b : a))[what];
  const [field, points] = [worst("field"), worst("points")];
  const tooMany = counts.filter((count) => count.field.most > 3).length;
  kept &&= tooMany === 0;
  console.log(
    `${name}: a whole field flashes ${field.most} times in a second, at ${field.at.toFixed(1)} s` +
      `${counts.length > 1 ? `, and more than three times in ${tooMany} of ${counts.length}` : ""}. On ` +
      `${(100 * points.most).toFixed(1)}% of a field each point flashes more than three times, at ${points.at.toFixed(1)} s.`,
  );
}
await browser.close();
console.log(kept ? "No whole field flashes more than three times in a second." : "A whole field flashes too often.");
process.exitCode = kept ? 0 : 1;

async function countOn(viewport, { from, seconds, click, holds, ends }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.route("**/api/**", (route) => route.abort());
  await page.addInitScript(clockByHand);
  await page.goto(`${site}${from}?quality=high`);
  await page.waitForFunction(() => window.__showroom?.arrived && window.__showroom.models.length > 5);
  // The detailed models come next. They would hold the first pictures.
  await page.waitForTimeout(3000);
  await page.evaluate(prepareToCount);
  await page.evaluate(() => window.byHand.stop());
  if (click) {
    await page.locator(click).first().click();
  }
  const result = await page.evaluate(([time, key]) => window.countFlashes(time, key), [seconds, holds]);
  const { rig, eye } = await page.evaluate(() => ({ ...window.__showroom }));
  if (rig !== ends) {
    throw new Error(`${seconds} s after ${from} the camera is ${rig} at ${eye}, and not ${ends}: count for longer.`);
  }
  await context.close();
  return result;
}

/** Runs in the page before everything else: from `stop` on, a picture is drawn only when `step` asks for it. */
function clockByHand() {
  const ask = window.requestAnimationFrame.bind(window);
  let waiting = [];
  let now = null;
  let latest = 0;
  window.requestAnimationFrame = (draw) => {
    if (now === null) return ask((at) => draw((latest = at)));
    waiting.push(draw);
    return -waiting.length;
  };
  window.byHand = {
    stop: () => void (now = latest),
    step: (ms) => {
      now += ms;
      const due = waiting;
      waiting = [];
      due.forEach((draw) => draw(now));
    },
  };
}

/** Runs in the page: it draws one picture after the other and keeps the two numbers. */
function prepareToCount() {
  const FRAMES_A_SECOND = 60;
  /** One point stands for so many pixels in each direction. Finer patterns the rule leaves out. */
  const POINT = 4;
  const FIELD = { width: Math.round(341 / POINT), height: Math.round(256 / POINT) };
  const linear = Float32Array.from({ length: 256 }, (_, value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

  /** Counts for many series of luminances at once how often each has flashed within the last second. */
  class Flashes {
    constructor(size) {
      /** Whether a series gets brighter, 1, or darker, -1, and the outermost value on its way since it turned. */
      this.direction = new Int8Array(size);
      this.outermost = new Float32Array(size).fill(NaN);
      // The frames of the last eight turns: four flashes, one more than the rule allows.
      this.turns = Array.from({ length: 8 }, () => new Int32Array(size).fill(-1e6));
    }
    /** Takes the next value of a series, and says how many flashes, pairs of turns, its last second has. */
    next(k, value, frame) {
      const last = this.outermost[k];
      if (Number.isNaN(last)) {
        this.outermost[k] = value;
      } else if (this.direction[k] !== 0 && (value - last) * this.direction[k] > 0) {
        this.outermost[k] = value;
      } else if (Math.abs(value - last) >= 0.1 && Math.min(value, last) < 0.8) {
        this.direction[k] = Math.sign(value - last);
        this.outermost[k] = value;
        for (let n = this.turns.length - 1; n > 0; n--) this.turns[n][k] = this.turns[n - 1][k];
        this.turns[0][k] = frame;
      }
      let turns = 0;
      while (turns < this.turns.length && frame - this.turns[turns][k] < FRAMES_A_SECOND) turns++;
      return Math.floor(turns / 2);
    }
  }

  /** The most flashes in a second of a light that blinks so many times a second and changes by so much. */
  const ofBlinking = (times, change) => {
    const light = new Flashes(1);
    const bright = (frame) => Math.floor((2 * times * frame) / FRAMES_A_SECOND) % 2;
    return Math.max(...Array.from({ length: 120 }, (_, frame) => light.next(0, bright(frame) * change, frame)));
  };
  const known = [ofBlinking(4, 0.2), ofBlinking(3, 0.2), ofBlinking(4, 0.09)];
  if (String(known) !== "4,3,0") throw new Error(`It counts wrong: ${known} in place of 4,3,0.`);

  window.countFlashes = async (seconds, key) => {
    const hall = document.querySelector("canvas");
    const { width, height } = hall.getBoundingClientRect();
    const copy = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
    const [across, down] = [Math.floor(width / POINT), Math.floor(height / POINT)];
    // Fields all over the picture, each a quarter of a field from the next.
    const starts = (size, field) => {
      const last = Math.max(0, size - field);
      const step = Math.round(field / 4);
      return [...Array(Math.floor(last / step) + 1).keys()].map((n) => n * step).concat(last);
    };
    const fields = starts(down, FIELD.height).flatMap((top) =>
      starts(across, FIELD.width).map((left) => ({ left, top })),
    );
    const ofPoints = new Flashes(across * down);
    const ofFields = new Flashes(fields.length);
    const result = { field: { most: 0, at: 0 }, points: { most: 0, at: 0 } };
    const note = (what, value, frame) => {
      if (value > result[what].most) result[what] = { most: value, at: frame / FRAMES_A_SECOND };
    };

    for (let frame = 0; frame < seconds * FRAMES_A_SECOND; frame++) {
      // A key that is held repeats, and the page has to hear of each arrival.
      if (key && frame % 10 === 0) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, repeat: frame > 0 }));
        await new Promise((resolve) => setTimeout(resolve));
      }
      window.byHand.step(1000 / FRAMES_A_SECOND);
      // At once: the browser throws the picture away when this task is over.
      copy.drawImage(hall, 0, 0, width, height);
      const { data } = copy.getImageData(0, 0, across * POINT, down * POINT);
      const light = new Float32Array(across * down);
      for (let y = 0, k = 0; y < down * POINT; y++) {
        const row = Math.floor(y / POINT) * across;
        for (let x = 0; x < across * POINT; x++, k += 4) {
          light[row + Math.floor(x / POINT)] +=
            (0.2126 * linear[data[k]] + 0.7152 * linear[data[k + 1]] + 0.0722 * linear[data[k + 2]]) / POINT ** 2;
        }
      }
      const flashing = light.map((value, k) => (ofPoints.next(k, value, frame) > 3 ? 1 : 0));
      for (const [n, { left, top }] of fields.entries()) {
        let [sum, those, points] = [0, 0, 0];
        for (let y = top; y < Math.min(down, top + FIELD.height); y++) {
          for (let k = y * across + left; k < y * across + Math.min(across, left + FIELD.width); k++) {
            sum += light[k];
            those += flashing[k];
            points++;
          }
        }
        note("field", ofFields.next(n, sum / points, frame), frame);
        note("points", those / (FIELD.width * FIELD.height), frame);
      }
    }
    return result;
  };
}
