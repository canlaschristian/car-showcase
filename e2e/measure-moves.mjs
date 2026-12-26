/**
 * Measures the moves of the camera in Edge on the graphics card, as a visitor makes them
 * (docs/performance.md): from the doorway to the first car, from car to car, from view to view, and back to the hall. For each
 * move it gives how long the picture changed, how much of the way the camera went in the first and in the last
 * fifth of that time, and how often the screen showed a picture twice: for each of its refreshes the engine must
 * draw a new picture, and in time. It counts the same for the 1.2 s after the camera has landed, in which the light of
 * the place still fades, so that a frame that comes late there holds it. Where the camera stays, as between a car and
 * its options, it counts the late frames of the 1.2 s after the click: the page changes then, and what it draws for
 * the first time can hold the picture.
 *
 *   node e2e/measure-moves.mjs [site] [high|low] [--late | --opening]
 *
 * Without a site it measures http://localhost:4200, and without a level both levels. With --late it flies to each of
 * the five cars while its detailed model comes: the page gets it 300 ms after the click, as a visitor on a slower line
 * would. With --opening it stands on the street instead, plays the opening as on a first visit, goes back out and
 * plays it again: there it counts every frame from the click until the last light wall is on. Measure a production
 * build: Angular's development mode adds work to every frame. Each level gets a fresh browser, as a first visit has:
 * the first time that a browser draws something new it compiles a shader for it, which can hold a frame for 70 ms.
 * The window fills the screen that it opens on, and the script finds that screen's speed from the frames of a picture
 * that stands still. Leave the mouse and the keys alone for the minute that it runs.
 */
import { chromium } from "@playwright/test";

const late = process.argv.includes("--late");
const opening = process.argv.includes("--opening");
const [site = "http://localhost:4200", level] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const levels = level ? [level] : ["high", "low"];
/** How long after the click on the first car its detailed model comes, with --late. */
const LATE_MS = 300;
/** How long after landing the light of the place still fades. */
const AFTER_LANDING_MS = 1200;
/** How long after a click that leaves the camera where it is the page still changes. */
const AFTER_CLICK_MS = 1200;

const DIAL = "app-hall-dial a";
const NEXT = "app-top-bar a[rel=next]";
const PREVIOUS = "app-top-bar a[rel=prev]";
const TABS = "app-car-page nav.tabs a";
const VIEWS = "app-car-views [aria-label=Views] button";
/** The name of the site leads from a car to the hall, and from the hall to the street. */
const UP = "app-top-bar a.wordmark";

/**
 * The moves in the order that a visitor makes them: an element to click, found by its selector and how its text
 * begins, or a key.
 */
const ALL_MOVES = [
  { name: "doorway to the Porsche", click: [DIAL, "Porsche"] },
  { name: "Porsche to the BMW", click: [NEXT] },
  { name: "BMW to the Porsche", click: [PREVIOUS] },
  { name: "the car to its options", click: [TABS, "Options"] },
  { name: "three-quarter to front", click: [VIEWS, "Front"] },
  { name: "front to side", click: [VIEWS, "Side"] },
  { name: "side to rear", click: [VIEWS, "Rear"] },
  { name: "rear to top", click: [VIEWS, "Top"] },
  { name: "top to detail", click: [VIEWS, "Detail"] },
  { name: "detail to three-quarter", click: [VIEWS, "Three-quarter"] },
  { name: "the buttons that turn it", click: ["app-picture-floor button.turn"] },
  { name: "a step around the car", click: ['app-turn-pad [aria-label="Turn right"]'] },
  { name: "Porsche to the BMW, with options", click: [NEXT] },
  { name: "the options to the car", click: [TABS, "The car"] },
  { name: "BMW to the hall", click: [UP] },
  { name: "a step along the hall", key: "ArrowUp" },
];
/**
 * Always to a car that the engine has no detailed model of: at the doorway it has those of the Porsche and the BMW, and
 * at a car those of its neighbours. So the first is held back, and the BMW comes after the Audi.
 */
const LATE_MOVES = [
  { name: "hall to the Porsche", click: [DIAL, "Porsche"] },
  { name: "back to the hall", click: [UP] },
  { name: "hall to the Audi", click: [DIAL, "Audi"] },
  { name: "Audi to the BMW", click: ["#cars a", "BMW"] },
  { name: "back to the hall", click: [UP] },
  { name: "hall to the Lancia", click: [DIAL, "Lancia"] },
  { name: "Lancia to the Mazda", click: ["#cars a", "Mazda"] },
];
/** With the time after the click in which every frame counts. The opening takes 8 s. */
const OPENING_MOVES = [
  { name: "the opening", click: ["app-entrance a.button"], countMs: 8200 },
  { name: "back to the street", click: [UP], countMs: 600 },
  { name: "the opening again", click: ["app-entrance a.button"], countMs: 8200 },
  { name: "back to the street again", click: [UP], countMs: 600 },
];
const MOVES = opening ? OPENING_MOVES : late ? LATE_MOVES : ALL_MOVES;

/**
 * Lets each detailed model come 300 ms after the page has asked for it, and the first, which the page asks for as soon
 * as the hall is there, 300 ms after the first click: its file is fetched at once, and handed over then.
 */
async function holdDetailedModels(page) {
  let letThemCome;
  const held = new Promise((resolve) => (letThemCome = resolve));
  await page.route(/\/models\/.+\/(hero|lite)\.glb(\.gz)?$/, async (route) => {
    const asked = new Promise((resolve) => setTimeout(resolve, LATE_MS));
    const response = await route.fetch();
    await Promise.all([held, asked]);
    // The engine may have given it up meanwhile.
    await route.fulfill({ response }).catch(() => undefined);
  });
  return letThemCome;
}

/** Notes every frame of the screen: its time, the engine's count of drawn pictures, the eye and the arrival. */
function record() {
  const frames = [];
  window.__measured = { frames, marks: [] };
  const note = (t) => {
    const state = window.__showroom;
    if (state) {
      frames.push({ t, drawn: state.frames, eye: state.eye, arrived: state.arrived, models: state.models.join(" ") });
    }
    requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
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
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The longest of these frames, and how often the screen showed a picture twice in them. */
function lateFrames(frames, refresh, since, words) {
  const found = { longest: 0, twice: 0, gaps: [] };
  for (let k = 1; k < frames.length; k++) {
    const gap = frames[k].t - frames[k - 1].t;
    found.longest = Math.max(found.longest, gap);
    const missed = Math.max(0, Math.round(gap / refresh) - 1);
    found.twice += missed;
    if (missed > 0) {
      found.gaps.push(`${gap.toFixed(1)} ms at ${(frames[k - 1].t - since).toFixed(0)} ms after ${words}`);
    }
  }
  return found;
}

/** Every frame of so long after the click: how late it came, and whether the engine drew a new picture for it. */
function analyseWhole(frames, from, countMs, refresh) {
  const before = frames.filter((frame) => frame.t < from).at(-1);
  const run = [before, ...frames.filter((frame) => frame.t >= from && frame.t <= from + countMs)];
  const found = lateFrames(run, refresh, from, "the click");
  const first = run.findIndex((frame, k) => k > 0 && frame.drawn > run[k - 1].drawn);
  const last = run.findLastIndex((frame, k) => k > 0 && frame.drawn > run[k - 1].drawn);
  const drawing = run.slice(first, last + 1);
  return {
    ...found,
    waitMs: run[first].t - from,
    ms: run[last].t - from,
    frames: drawing.length,
    notDrawn: drawing
      .filter((frame, k) => k > 0 && frame.drawn === drawing[k - 1].drawn)
      .map(({ t }) => `${(t - from).toFixed(0)} ms`),
  };
}

/** What one move did, from the frames between its start and the start of the next. */
function analyse(frames, from, to, refresh) {
  const before = frames.filter((frame) => frame.t < from).at(-1);
  const run = frames.filter((frame) => frame.t >= from && frame.t < to);
  const first = run.findIndex((frame) => distance(frame.eye, before.eye) > 0);
  if (first < 0) {
    const after = run.filter((frame) => frame.t <= from + AFTER_CLICK_MS);
    return { stayed: lateFrames([before, ...after], refresh, from, "the click") };
  }
  const left = run.findIndex((frame) => !frame.arrived);
  const arrival = left < 0 ? -1 : run.findIndex((frame, k) => k > left && frame.arrived);
  // Without a departure the camera only glided, for example after the panel: then the last frame that moved ends it.
  const last =
    arrival >= 0
      ? arrival
      : run.findLastIndex((frame, k) => k > 0 && distance(frame.eye, run[k - 1].eye) > 0);
  const shown = [first > 0 ? run[first - 1] : before, ...run.slice(first, last + 1)];
  const start = shown[0].t;
  const ms = shown.at(-1).t - start;
  let twice = 0;
  let notDrawn = 0;
  let longest = 0;
  const gaps = [];
  const way = [0];
  for (let k = 1; k < shown.length; k++) {
    const gap = shown[k].t - shown[k - 1].t;
    longest = Math.max(longest, gap);
    const missed = Math.max(0, Math.round(gap / refresh) - 1);
    twice += missed;
    if (missed > 0) {
      const models = shown[k].models === shown[k - 1].models ? "" : `, models now ${shown[k].models}`;
      gaps.push(`${gap.toFixed(1)} ms at ${(shown[k - 1].t - start).toFixed(0)} ms${models}`);
    }
    if (shown[k].drawn === shown[k - 1].drawn) {
      notDrawn++;
    }
    way.push(way[k - 1] + distance(shown[k].eye, shown[k - 1].eye));
  }
  // After landing the camera stands, but the light still fades: a late frame holds it.
  const landed = run[arrival]?.t ?? Infinity;
  const landing = lateFrames(
    run.filter((frame) => frame.t >= landed && frame.t <= landed + AFTER_LANDING_MS),
    refresh,
    landed,
    "landing",
  );
  const total = way.at(-1);
  /** The share of the way that the camera had gone at a share of the time. */
  const wayAt = (share) => {
    const t = start + share * ms;
    const k = shown.findIndex((frame) => frame.t >= t);
    if (k <= 0) {
      return k === 0 ? 0 : 1;
    }
    const part = (t - shown[k - 1].t) / (shown[k].t - shown[k - 1].t);
    return (way[k - 1] + part * (way[k] - way[k - 1])) / total;
  };
  /** When another model stood in a bay, after the start of the move. */
  const models = run.filter((frame, k) => frame.models !== (run[k - 1] ?? before).models).map(({ t }) => t - start);
  return {
    models: models.filter((t) => t < ms),
    waitMs: run[first].t - from,
    ms,
    frames: shown.length - 1,
    longest,
    twice,
    notDrawn,
    metres: total,
    firstFifth: wayAt(0.2),
    lastFifth: 1 - wayAt(0.8),
    arrived: arrival >= 0,
    gaps,
    landing,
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
  const letModelsCome = late ? await holdDetailedModels(page) : null;
  // The whole screen, as F11 gives it.
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
  await page.goto(`${site}/${opening ? "" : "hall"}?quality=${level}`);
  await page.waitForFunction(() => window.__showroom?.arrived === true, null, { timeout: 60_000 });
  await rest(page, 2000);
  await page.evaluate(record);
  // A second of a picture that stands still gives the speed of the screen.
  await page.waitForTimeout(1000);

  for (const move of MOVES) {
    if (move.key) {
      await page.evaluate((name) => window.__measured.marks.push({ name, t: performance.now() }), move.name);
      await page.keyboard.press(move.key);
    } else {
      const found = await page.evaluate(
        ([name, selector, text]) => {
          const element = [...document.querySelectorAll(selector)].find(
            (each) => text === undefined || each.textContent.trim().startsWith(text),
          );
          if (!element) {
            return false;
          }
          window.__measured.marks.push({ name, t: performance.now() });
          element.click();
          return true;
        },
        [move.name, ...move.click],
      );
      if (!found) {
        throw new Error(`Nothing to click for "${move.name}": ${move.click.join(", ")}`);
      }
    }
    if (letModelsCome) {
      await page.waitForTimeout(LATE_MS);
      letModelsCome();
    }
    // The light goes on for 1.1 s after the camera has arrived.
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
  let allTwice = 0;
  let allLandingTwice = 0;
  if (opening) {
    marks.forEach((mark, k) => {
      const { countMs } = MOVES[k];
      const { longest, twice, gaps, waitMs, ms, frames: drawn, notDrawn } = analyseWhole(frames, mark.t, countMs, refresh);
      console.log(
        `  ${mark.name.padEnd(26)} first picture after ${waitMs.toFixed(0)} ms, last after ${ms.toFixed(0)} ms: ${drawn} frames, ` +
          `the longest ${longest.toFixed(1)} ms, ${twice} pictures shown twice, ${notDrawn.length} frames without a new one` +
          (notDrawn.length > 0 ? ` (after ${notDrawn.slice(0, 5).join(", ")})` : ""),
      );
      gaps.forEach((gap) => console.log(`      a frame of ${gap}`));
    });
    if (errors.length > 0) {
      console.log(`  errors on the page: ${errors.join("; ")}`);
    }
    await context.close();
    continue;
  }
  console.log(
    "  move                              wait   time  frames  longest  twice  not drawn  way    first fifth  last fifth" +
      "  after landing: longest  twice",
  );
  marks.forEach((mark, k) => {
    const result = analyse(frames, mark.t, marks[k + 1]?.t ?? Infinity, refresh);
    if (result.stayed) {
      const { longest, twice, gaps } = result.stayed;
      console.log(
        `  ${mark.name.padEnd(32)}  the camera stayed; in the 1.2 s after the click the longest frame ` +
          `${longest.toFixed(1)} ms, ${twice} pictures shown twice`,
      );
      gaps.forEach((gap) => console.log(`      a frame of ${gap}`));
      return;
    }
    allTwice += result.twice + result.notDrawn;
    allLandingTwice += result.landing.twice;
    console.log(
      `  ${mark.name.padEnd(32)} ${result.waitMs.toFixed(0).padStart(4)} ms ${result.ms.toFixed(0).padStart(4)} ms` +
        ` ${String(result.frames).padStart(6)} ${result.longest.toFixed(1).padStart(6)} ms ${String(result.twice).padStart(5)}` +
        ` ${String(result.notDrawn).padStart(10)}  ${result.metres.toFixed(1).padStart(4)} m` +
        ` ${(100 * result.firstFifth).toFixed(0).padStart(8)}% ${(100 * result.lastFifth).toFixed(1).padStart(10)}%` +
        (result.arrived
          ? ` ${result.landing.longest.toFixed(1).padStart(17)} ms ${String(result.landing.twice).padStart(6)}`
          : "  (glided)"),
    );
    for (const gap of [...result.gaps, ...result.landing.gaps]) {
      console.log(`      a frame of ${gap}`);
    }
    if (late && !mark.name.startsWith("back")) {
      const came = result.models.map((t) => `${t.toFixed(0)} ms`).join(", ");
      console.log(`      the detailed model stood in its bay ${came ? `after ${came}` : "only after the landing"}`);
    }
  });
  console.log(`  pictures shown twice during the moves: ${allTwice}, in the 1.2 s after landing: ${allLandingTwice}`);
  if (errors.length > 0) {
    console.log(`  errors on the page: ${errors.join("; ")}`);
  }
  await context.close();
}
