/**
 * Compares the hall of the website with the hall of Blender, from the same camera points: Cycles renders it with
 * its real lamps (assets/blender/render_views.py), and the website shows it on Low, where nothing acts but the
 * baked light, its scale, the exposure and the tone mapping. If the mean brightness of five areas of each picture
 * agrees within 10%, the light is right on its whole way, from the watts of the lamps to the screen.
 *
 *   node e2e/compare-views.mjs [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web). Run render_views.py first: it writes
 * Blender's pictures to assets/source/hall/views/, and this script writes the website's next to them, as
 * web-<name>.png. The browser draws without the graphics card, as in the browser tests: slow, but the same
 * colours, and no window opens. The areas lie away from the cars and the sign over the gate, which Blender's hall does
 * not have, and away from the lamps, whose glow on Low is the website's own. The website goes to the doorway and the
 * street with buttons of the ?perf panel, and walks to the points before the first and the last bay with the arrow
 * key, where it turns 16° towards the bay, as render_views.py turns Blender's camera. On the street its camera stands
 * where Blender's does, but with a lens of its own, and shows the front above the words of the page. So the script
 * works out where each area of Blender's picture lies in the website's.
 *
 * The steel has no baked light: the picture of the hall lights it, seen from one point. Its areas are shown too,
 * but they do not count, because that picture cannot be exact for every beam.
 *
 * Blender's pictures have no light walls: hall.py leaves their lamps out of every render, and bake.py bakes their
 * light on a layer of its own, which the website adds in the colour of each car's paint. So the website fades its
 * walls down first. A dark light wall still hides the brick behind it, so no area lies there.
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const site = process.argv[2] ?? "http://localhost:4200";
const folder = fileURLToPath(
  new URL("../assets/source/hall/views/", import.meta.url),
);
/** As render_views.py renders them. */
const SIZE = { width: 640, height: 360 };
const LENS_DEG = 38;
const ALLOWED = 0.1;

/**
 * The views, each with the button of the ?perf panel that goes there or the hall position that the arrow key walks
 * to, and its areas as shares of the width and height of Blender's picture: left, top, right, bottom.
 */
const VIEWS = [
  {
    name: "Cam_Doors",
    button: "Hall",
    areas: [
      { what: "brick on the left", box: [0.105, 0.3, 0.155, 0.5] },
      // The pools of the uplights on the boards are softer in the light picture, so the area takes in whole ones.
      { what: "roof: boards and trusses", box: [0.3, 0.0, 0.7, 0.12] },
      { what: "end wall", box: [0.44, 0.42, 0.56, 0.5] },
      { what: "floor before the doors", box: [0.25, 0.8, 0.5, 0.95] },
      // Above the light wall of the first bay, which stands below it since milestone 5. Blender leaves the wall out.
      { what: "brick on the right, high", box: [0.92, 0.05, 0.965, 0.18] },
      {
        what: "steel: first column, left",
        box: [0.005, 0.2, 0.025, 0.6],
        steel: true,
      },
      { what: "steel: trusses", box: [0.3, 0.12, 0.7, 0.2], steel: true },
    ],
  },
  {
    // 12 m before the first car, turned 16° towards it. The car stands in the middle, its light wall on the right.
    name: "Cam_Hall_Start",
    position: 1,
    areas: [
      { what: "brick on the left", box: [0.008, 0.26, 0.035, 0.36] },
      { what: "roof: boards and trusses", box: [0.05, 0.0, 0.55, 0.08] },
      { what: "end wall", box: [0.2, 0.43, 0.32, 0.5] },
      { what: "floor on the left", box: [0.02, 0.82, 0.3, 0.97] },
      // Above the light wall of the first bay, whose top falls from 0.24 to 0.1 across this area.
      { what: "brick on the right, high", box: [0.72, 0.0, 0.92, 0.06] },
      {
        what: "steel: column on the left",
        box: [0.132, 0.3, 0.14, 0.5],
        steel: true,
      },
    ],
  },
  {
    // Before the fifth and last bay, turned towards it. The window in the corner is darker in Blender's picture, so
    // the areas leave it out.
    name: "Cam_Hall_End",
    position: 5,
    areas: [
      { what: "end wall, left", box: [0.0, 0.3, 0.07, 0.5] },
      { what: "end wall, washed", box: [0.2, 0.3, 0.35, 0.5] },
      { what: "green base of the end wall", box: [0.1, 0.57, 0.2, 0.62] },
      // Above the light wall of the bay, whose top rises from 0.28 to 0.07 along it.
      { what: "brick on the right, high", box: [0.66, 0.02, 0.8, 0.12] },
      { what: "floor on the left", box: [0.02, 0.82, 0.28, 0.97] },
      {
        what: "steel: column in the corner",
        box: [0.61, 0.15, 0.625, 0.5],
        steel: true,
      },
    ],
  },
  {
    name: "Cam_Outside",
    button: "Outside",
    areas: [
      { what: "neighbour's brick, left", box: [0.18, 0.3, 0.21, 0.6] },
      { what: "pillar on the left", box: [0.2625, 0.25, 0.2875, 0.5] },
      { what: "pillar on the right", box: [0.7125, 0.25, 0.7325, 0.5] },
      // Only its lit part: the street behind it is so dark that one step of a picture's 255 is more than 10%.
      { what: "forecourt", box: [0.3, 0.82, 0.7, 0.88] },
      { what: "sky", box: [0.02, 0.2, 0.14, 0.3] },
    ],
  },
];

const browser = await chromium.launch({
  // As in playwright.config.ts: WebGL drawn on the processor.
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader-webgl",
    "--enable-unsafe-swiftshader",
  ],
});
try {
  // Without the content policy, which would forbid the page to read the pictures that are measured in it.
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1, bypassCSP: true });
  await page.goto(`${site}/hall?perf`);
  await page.waitForFunction(() => window.__showroom?.arrived === true, null, {
    timeout: 180_000,
  });
  await page.getByRole("button", { name: "Low", exact: true }).click();
  await page
    .getByRole("group", { name: "Light walls" })
    .getByRole("button", { name: "Fade down" })
    .click();
  await page.waitForFunction(
    () => window.__showroom?.walls.every(({ open }) => open === 0),
    null,
    { timeout: 60_000 },
  );
  const results = [];
  for (const view of VIEWS) {
    if (view.button) {
      await page.getByRole("button", { name: view.button, exact: true }).click();
    }
    // One step after the other, as a visitor walks, until the camera stands at the position.
    while (view.position && (await hallPosition(page)) < view.position) {
      const from = await hallPosition(page);
      await page.keyboard.press("ArrowUp");
      await page.waitForFunction(
        (to) => window.__showroom?.hallPosition === to,
        Math.round(from) + 1,
        { timeout: 60_000 },
      );
    }
    await page.waitForFunction(
      () => window.__showroom?.arrived === true,
      null,
      { timeout: 60_000 },
    );
    // A few pictures for the new place and level. On the processor one takes up to a second.
    await page.waitForTimeout(4000);
    // Only the canvas: the page's text and the panel lie on top of it.
    const hidden = await page.addStyleTag({
      content:
        "* { visibility: hidden !important; } canvas { visibility: visible !important; }",
    });
    const shot = await page.screenshot({
      path: `${folder}web-${view.name}.png`,
    });
    await hidden.evaluate((style) => style.remove());
    const blender = readFileSync(`${folder}${view.name}.png`);
    const { lens, covered } = await page.evaluate(() => window.__showroom);
    const boxes = view.areas.map(({ box }) => box);
    const [cycles, website] = await Promise.all([
      meansOf(page, blender, boxes),
      meansOf(
        page,
        shot,
        boxes.map((box) => onTheWebsite(box, lens, covered)),
      ),
    ]);
    view.areas.forEach((area, index) => {
      results.push({
        view: view.name,
        area: area.what,
        steel: area.steel === true,
        cycles: cycles[index],
        website: website[index],
      });
    });
  }

  let failed = 0;
  console.log(
    "Mean brightness on the screen, linear, Cycles against the website on Low:",
  );
  for (const { view, area, steel, cycles, website } of results) {
    const off = website / cycles - 1;
    const ok = Math.abs(off) <= ALLOWED;
    failed += ok || steel ? 0 : 1;
    const verdict = steel
      ? "not counted"
      : ok
        ? "ok"
        : off > 0
          ? "too bright"
          : "too dark";
    console.log(
      `  ${view.padEnd(14)} ${area.padEnd(27)} ${cycles.toFixed(4)}  ${website.toFixed(4)}  ` +
        `${(off * 100).toFixed(1).padStart(6)}%  ${verdict}`,
    );
  }
  if (failed > 0) {
    const counted = results.filter(({ steel }) => !steel).length;
    console.error(
      `${failed} of ${counted} areas differ by more than ${ALLOWED * 100}%.`,
    );
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}

function hallPosition(page) {
  return page.evaluate(() => window.__showroom?.hallPosition ?? 0);
}

/**
 * Where an area of Blender's picture lies in the website's. Both cameras stand at the same point and look the same way.
 * The website's looks through a lens of its own, and the middle of its picture is the middle of what no panel covers.
 */
function onTheWebsite(box, lensDeg, covered) {
  const { width, height } = SIZE;
  const free = { width: width - covered.right, height: height - covered.bottom };
  const tangent = (degrees) => Math.tan((degrees * Math.PI) / 360);
  const larger = ((free.height / height) * tangent(LENS_DEG)) / tangent(lensDeg);
  const placed = box.map((share, k) =>
    k % 2 === 0
      ? free.width / 2 / width + (share - 0.5) * larger
      : free.height / 2 / height + (share - 0.5) * larger,
  );
  if (placed.some((share) => share < 0 || share > 1)) {
    throw new Error(`The website does not show all of this area: ${box}`);
  }
  return placed;
}

/**
 * The mean brightness of each area of a picture, as light on the screen: each pixel back from sRGB to linear, then
 * its luminance by Rec. 709. The browser reads the picture, so no package for pictures is needed.
 */
function meansOf(page, png, boxes) {
  return page.evaluate(
    async ({ data, boxes }) => {
      const picture = await createImageBitmap(await (await fetch(data)).blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext("2d");
      context.drawImage(picture, 0, 0);
      const linear = (value) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return boxes.map(([left, top, right, bottom]) => {
        const x = Math.round(left * picture.width);
        const y = Math.round(top * picture.height);
        const width = Math.max(1, Math.round((right - left) * picture.width));
        const height = Math.max(1, Math.round((bottom - top) * picture.height));
        const pixels = context.getImageData(x, y, width, height).data;
        let sum = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          sum +=
            0.2126 * linear(pixels[index]) +
            0.7152 * linear(pixels[index + 1]) +
            0.0722 * linear(pixels[index + 2]);
        }
        return sum / (pixels.length / 4);
      });
    },
    { data: `data:image/png;base64,${png.toString("base64")}`, boxes },
  );
}
