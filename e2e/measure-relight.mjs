/**
 * Measures the frames while a light wall changes its colour, in Edge on the graphics card (sections 2.4 and 3.6 of
 * PLAN.md). The camera stands at the second place of the hall, where both cars and both light walls show, and the
 * ?perf panel gives the Porsche Paper white and then Signal red again: each time its wall glides from red to yellow
 * or back, and the engine makes its pictures of light again, as often as the level allows. It gives the longest
 * frame of each glide, how often the screen showed a picture twice in the 2.5 s after the click, and how many faces
 * of cube pictures the graphics card drew into during the glide: each picture of light draws into the same number,
 * 78, so they count the pictures.
 *
 *   node e2e/measure-relight.mjs [site] [high|low] [runs]
 *
 * Without a site it measures http://localhost:4200, without a level both levels, and without runs one run of each.
 * Measure a production build: Angular's development mode adds work to every frame. Each level gets a fresh browser.
 * Leave the mouse and the keys alone while it runs. Until the BMW is published the page gets it in the second bay
 * in place of the catalogue file, with the model of the Porsche, as `withSecondCar` in e2e/showroom.ts does, but in
 * Lagoon blue, so that its wall is blue and the Porsche's red.
 */
import { chromium } from "@playwright/test";

const [site = "http://localhost:4200", level, runs = "1"] = process.argv.slice(2);
const levels = level ? [level] : ["high", "low"];

async function withSecondCar(page) {
  await page.route("**/catalogue/catalogue.json", async (route) => {
    const response = await route.fetch();
    const catalogue = await response.json();
    const [porsche] = catalogue.cars;
    const card = {
      ...porsche.card,
      slug: "bmw-m3-1986",
      make: "BMW",
      model: "M3",
      variant: "E30",
      year: 1986,
      wallText: "M3",
    };
    const optionGroups = porsche.optionGroups.map((group) =>
      group.code !== "paint"
        ? group
        : {
            ...group,
            options: group.options.map((option) => ({
              ...option,
              isDefault: option.code === "paint-lagoon-blue",
            })),
          },
    );
    catalogue.cars.push({ ...porsche, card, optionGroups });
    catalogue.showroom.bays.push({ anchor: "Bay_02", sequence: 2, car: card });
    await route.fulfill({ response, json: catalogue });
  });
}

/** Counts the faces of cube pictures that the graphics card draws into. */
function countFaces() {
  const bind = WebGL2RenderingContext.prototype.framebufferTexture2D;
  window.__faces = 0;
  WebGL2RenderingContext.prototype.framebufferTexture2D = function (target, attachment, face, ...rest) {
    // TEXTURE_CUBE_MAP_POSITIVE_X to TEXTURE_CUBE_MAP_NEGATIVE_Z.
    if (face >= 0x8515 && face <= 0x851a) {
      window.__faces++;
    }
    return bind.call(this, target, attachment, face, ...rest);
  };
}

async function until(page, test, what) {
  const started = Date.now();
  while (Date.now() - started < 90_000) {
    if (await page.evaluate(test)) {
      return;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`The page never ${what}.`);
}

async function measure(browser, level, run) {
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await withSecondCar(page);
  await context.addInitScript(countFaces);
  // The whole screen, as F11 gives it, as e2e/measure-moves.mjs measures.
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
  await page.goto(`${site}/hall?perf&quality=${level}`);
  await until(
    page,
    () => {
      const state = window.__showroom;
      return state?.arrived && state.models.length >= 3 && state.walls.every((wall) => wall.open === 1);
    },
    "came to rest in the hall with both cars",
  );
  await page.mouse.move(400, 500);
  await page.keyboard.press("ArrowUp");
  await until(page, () => window.__showroom?.place?.position === 1 && window.__showroom.arrived, "reached its second place");
  // The walls and the walk come to rest.
  await page.waitForTimeout(3000);

  await page.evaluate(() => {
    window.__frames = [];
    const record = (time) => {
      window.__frames.push(time);
      window.__recording = requestAnimationFrame(record);
    };
    window.__recording = requestAnimationFrame(record);
  });
  const paints = page.getByRole("group", { name: "Paint of the Porsche 911 Turbo" });
  const now = () => page.evaluate(() => performance.now());
  const faces = () => page.evaluate(() => window.__faces);
  await page.waitForTimeout(500);
  const glides = [];
  for (const paint of ["Paper white", "Signal red"]) {
    const from = { at: await now(), faces: await faces() };
    await paints.getByRole("button", { name: paint }).click();
    await page.waitForTimeout(3000);
    const wall = await page.evaluate(() => window.__showroom.walls.find(({ bay }) => bay === "Bay_01").color);
    glides.push({ paint, from, faces: (await faces()) - from.faces, wall });
  }
  const frames = await page.evaluate(() => {
    cancelAnimationFrame(window.__recording);
    return window.__frames;
  });
  const { memory, walls } = await page.evaluate(() => window.__showroom);
  await context.close();

  const gaps = frames.slice(1).map((time, index) => ({ at: time, ms: time - frames[index] }));
  const sorted = gaps.map(({ ms }) => ms).sort((one, other) => one - other);
  const refresh = sorted[Math.floor(sorted.length / 2)];
  console.log(
    `${level}, run ${run}: screen ${(1000 / refresh).toFixed(1)} Hz, ${memory.textures} pictures on the graphics card, walls ${walls
      .map(({ bay, color }) => `${bay} ${color}`)
      .join(", ")}${errors.length ? `, errors: ${errors.join("; ")}` : ""}`,
  );
  for (const { paint, from, faces: drawn, wall } of glides) {
    const during = gaps.filter(({ at }) => at > from.at && at < from.at + 2500);
    const longest = Math.max(...during.map(({ ms }) => ms));
    const twice = during.filter(({ ms }) => ms > 1.5 * refresh).length;
    console.log(
      `  to ${paint.padEnd(12)} wall ${wall}  longest ${longest.toFixed(1)} ms  shown twice ${twice} of ${during.length}  cube faces drawn ${drawn}`,
    );
  }
}

for (const each of levels) {
  // A browser of its own for each level: one that has drawn something before has already compiled its shaders.
  const browser = await chromium.launch({ channel: "msedge", headless: false });
  for (let run = 1; run <= Number(runs); run++) {
    await measure(browser, each, run);
  }
  await browser.close();
}
