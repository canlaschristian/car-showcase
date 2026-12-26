/**
 * Takes the pictures of the rims for the tiles of the options, into web/public/preview/rims-<version>/:
 * <slug>-<code of the rims>.webp, the front wheel of the car, cut out round, so that it goes with every paint.
 *
 *   node e2e/rim-pictures.mjs <version> [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web), with the catalogue file of today. Edge draws it
 * on the graphics card, without a window. The script never writes over a file: it takes what is missing in the folder.
 * When a car or a rim looks different, all of them get a new version, which web/src/app/data/car-pictures.ts names.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

// The pipeline of the models has the library for pictures.
const sharp = createRequire(new URL('../assets/pipeline/package.json', import.meta.url))('sharp');

const [version, site = 'http://localhost:4200'] = process.argv.slice(2);
if (!/^v\d+$/.test(version ?? '')) {
  throw new Error('Which version? node e2e/rim-pictures.mjs v1 [site]');
}
const folder = new URL(`../web/public/preview/rims-${version}/`, import.meta.url);
mkdirSync(folder, { recursive: true });

/** Upright, so that the close view shows the front wheel alone (web/src/showroom/camera/wheels.ts). */
const WINDOW = { width: 800, height: 1000 };
const VIEW = 'detail';
/** Twice as large as the largest tile shows it. */
const SIZE = 128;
/** So much more than the rim: a narrow ring of its tyre. */
const WITH_TYRE = 1.14;
/** A rim stands in the shadow of its car. As small as in a tile, its shape needs more light. */
const BRIGHTER = 1.6;

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: WINDOW, deviceScaleFactor: 2 });
// The page works from its file without the API, and the database can sleep.
await page.route('**/api/**', (route) => route.abort());

/** The close view of a car with these rims, once everything has come and stands still. */
async function wheel(slug, rims, others) {
  await page.goto(`${site}/cars/${slug}/configure?v=${VIEW}&o=${[rims, ...others].join('.')}&quality=high`);
  await page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });
  await page.waitForFunction((car) => {
    const { arrived, place, waiting, models, covered } = window.__showroom ?? {};
    return (
      arrived && place.slug === car && place.view.code === 'detail' && waiting === 0 &&
      covered.top + covered.right + covered.bottom === 0 &&
      models.some((file) => file.startsWith(car) && file.endsWith('hero.glb'))
    );
  }, slug);
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) break;
    await page.waitForTimeout(1000);
  }
  const problems = await page.evaluate(() => window.__showroom.problems);
  if (problems.length > 0) throw new Error(`${slug} with ${rims}: ${JSON.stringify(problems)}`);
  return page.screenshot();
}

/** Where two pictures of the same wheel differ, which is where the rim is: its middle and its half width and height. */
async function rimOf(one, other) {
  const [a, b] = await Promise.all(
    [one, other].map((picture) => sharp(picture).greyscale().raw().toBuffer({ resolveWithObject: true })),
  );
  const { width, height } = a.info;
  const columns = new Array(width).fill(0);
  const rows = new Array(height).fill(0);
  for (let k = 0; k < a.data.length; k++) {
    if (Math.abs(a.data[k] - b.data[k]) > 12) {
      columns[k % width]++;
      rows[Math.floor(k / width)]++;
    }
  }
  // A few pixels change elsewhere too, such as the light of the rims on the floor.
  const span = (counts) => {
    const seen = counts.map((count, at) => (count > 8 ? at : -1)).filter((at) => at >= 0);
    return { middle: (seen[0] + seen.at(-1)) / 2, half: (seen.at(-1) - seen[0]) / 2 };
  };
  return { x: span(columns), y: span(rows) };
}

const { cars } = await (await page.request.get(`${site}/catalogue/catalogue.json`)).json();
// Written only at the end: a new file in web/public/ makes the page server build again, and a page that loads in that
// moment can wait for ever.
const taken = [];
for (const { card, optionGroups } of cars) {
  const isStandard = ({ isDefault }) => isDefault;
  const group = optionGroups.find(({ code }) => code === 'rims');
  const others = optionGroups.filter((each) => each !== group).map(({ options }) => options.find(isStandard).code);
  const files = group.options.map(({ code }) => [code, new URL(`${card.slug}-${code}.webp`, folder)]);
  if (files.every(([, file]) => existsSync(file))) continue;

  const pictures = [];
  for (const [code] of files) pictures.push(await wheel(card.slug, code, others));
  const { x, y } = await rimOf(pictures[0], pictures[1]);
  const box = { width: Math.round(2 * x.half * WITH_TYRE), height: Math.round(2 * y.half * WITH_TYRE) };
  const at = { left: Math.round(x.middle - box.width / 2), top: Math.round(y.middle - box.height / 2) };
  const round = Buffer.from(
    `<svg width="${SIZE}" height="${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2 - 0.5}"/></svg>`,
  );
  for (const [index, [code, file]] of files.entries()) {
    if (existsSync(file)) continue;
    const square = await sharp(pictures[index])
      .extract({ ...at, ...box })
      .resize(SIZE, SIZE, { fit: 'fill' })
      .linear(BRIGHTER)
      .toBuffer();
    const cut = await sharp(square)
      .ensureAlpha()
      .composite([{ input: round, blend: 'dest-in' }])
      .webp({ quality: 80, effort: 6 })
      .toBuffer();
    taken.push({ name: `${card.slug}-${code}.webp`, file, cut });
  }
}
await browser.close();
for (const { name, file, cut } of taken) {
  writeFileSync(file, cut);
  console.log(`rims-${version}/${name}, ${cut.length} bytes`);
}
if (taken.length === 0) console.log(`rims-${version} has every picture. A new look gets a new version.`);
