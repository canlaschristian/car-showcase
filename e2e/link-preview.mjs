/**
 * Takes the picture that chats and social networks show for a link to the site, web/public/preview/hall-<version>.jpg:
 * the hall at its first stop, with the Porsche in front and the other four cars behind it, each in its first paint, and
 * without the page's own words.
 *
 *   node e2e/link-preview.mjs <version> [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web). Edge draws it on the graphics card, without a
 * window. The networks keep their copy of a picture for weeks. So a new look of the hall gets a new version, which
 * web/src/index.html names, and the script never writes over a file.
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const [version, site = "http://localhost:4200"] = process.argv.slice(2);
if (!/^v\d+$/.test(version ?? "")) {
  throw new Error("Which version? node e2e/link-preview.mjs v3 [site]");
}
const folder = new URL("../web/public/preview/", import.meta.url);
const file = fileURLToPath(new URL(`hall-${version}.jpg`, folder));
if (existsSync(file)) {
  throw new Error(`${file} is there already. A new picture gets a new version.`);
}

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
// The size that the networks ask for.
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
// The page works from its file without the API, and the database can sleep.
await page.route("**/api/**", (route) => route.abort());

/** Waits until the engine draws no more frames in the hall: every model is there and stands still. */
async function rest() {
  let last = -1;
  await page.waitForFunction(() => {
    const { arrived, place, waiting } = window.__showroom ?? {};
    return arrived && place.at === "hall" && waiting === 0;
  });
  for (;;) {
    const frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) return;
    last = frames;
    await page.waitForTimeout(1000);
  }
}

await page.goto(`${site}/hall?quality=high`);
await rest(); // at the doorway, because this visit has not walked yet
await page.keyboard.press("ArrowRight");
await rest();
const { quality, problems, walls } = await page.evaluate(() => window.__showroom);
if (quality !== "high" || problems.length > 0 || walls.some(({ open }) => open < 1)) {
  throw new Error(`The hall is not whole: ${JSON.stringify({ quality, problems, walls })}`);
}

await page.addStyleTag({ content: "app-root > :not(app-showroom-canvas) { visibility: hidden }" });
mkdirSync(folder, { recursive: true });
await page.screenshot({ path: file, type: "jpeg", quality: 90 });
await browser.close();
console.log(`${file}, ${Math.round(statSync(file).size / 1000)} kB`);
