/**
 * Takes the still pictures that the page shows until the 3D picture has come, or where there is none, into
 * web/public/stills/<version>/:
 *
 * - street.webp and street-upright.webp, the street before the hall: without cars, because the first 3D picture of the
 *   street has none yet.
 * - hall.webp and hall-upright.webp, the hall from its doorway.
 * - <slug>-<code of the paint>.webp, every car in each of its paints, in its first view.
 *
 *   node e2e/take-stills.mjs <version> [site]
 *
 * None of the page's own words is in them, nor the name of a car on its light wall: it moves with the shape of the
 * window, and one picture serves all of them. The styles in web/src/index.html say which part of the view it holds.
 *
 * The site is http://localhost:4200 by default (npm start --prefix web), with the catalogue file of today. Edge draws it
 * on the graphics card, without a window. Browsers keep a picture for a year, so the script never writes over a file: it
 * takes what is missing in the folder, such as the pictures of a new paint. When the hall, a car, a paint or a standard
 * option looks different, all of them get a new version, which web/src/index.html and web/src/app/data/stills.ts name.
 *
 * It also prints how far each car reaches to the sides, which stills.ts holds: another first view changes that.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

// The pipeline of the models has the library for pictures.
const sharp = createRequire(new URL('../assets/pipeline/package.json', import.meta.url))('sharp');

const [version, site = 'http://localhost:4200'] = process.argv.slice(2);
if (!/^v\d+$/.test(version ?? '')) {
  throw new Error('Which version? node e2e/take-stills.mjs v1 [site]');
}
const folder = new URL(`../web/public/stills/${version}/`, import.meta.url);
const isMissing = ({ name }) => !existsSync(new URL(`${name}.webp`, folder));

/** Every picture until the last one is taken: npm start loads the page again whenever a file in web/public/ changes. */
const taken = [];

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

/** It draws everything twice as large: made smaller again, the edges are smooth. The light walls have no names. */
async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  // The page works from its file without the API, and the database can sleep.
  await page.route('**/api/**', (route) => route.abort());
  await page.route('**/catalogue.json*', async (route) => {
    const answer = await route.fetch();
    const file = await answer.json();
    for (const { car } of file.showroom.bays) car.wallText = '';
    for (const { card } of file.cars) card.wallText = '';
    await route.fulfill({ response: answer, json: file });
  });
  return page;
}

/** Waits until the camera stands there and the engine draws no more frames: whatever moved has come to rest. */
async function rest(page, at, slug) {
  await page.waitForFunction(([at, slug]) => {
    const { arrived, place, waiting, models } = window.__showroom ?? {};
    return (
      arrived && place.at === at && place.slug === slug && waiting === 0 &&
      (at === 'entrance' || models.some((file) => file.startsWith(slug ?? '') && file.endsWith('hero.glb')))
    );
  }, [at, slug]);
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) break;
    await page.waitForTimeout(700);
  }
  const { quality, problems, walls } = await page.evaluate(() => window.__showroom);
  const lit = walls.filter(({ open }) => open === 1).length;
  // In the hall every wall is lit, at a car at least its own, and on the street none.
  if (quality !== 'high' || problems.length > 0 || lit < { entrance: 0, hall: walls.length, configure: 1 }[at]) {
    throw new Error(`The hall is not whole: ${JSON.stringify({ quality, problems, walls })}`);
  }
}

/** Takes the part of the window where the page would lay this picture. */
async function take(page, { name, kind, quality }) {
  const { clip, isInside } = await page.evaluate((kind) => {
    const still = document.createElement('div');
    still.className = `still ${kind}`;
    still.append(document.createElement('img'));
    // The width of the window must not decide how large it is.
    still.style.setProperty('--reaches', '0.1');
    for (const [edge, pixels] of Object.entries(window.__showroom.covered)) {
      still.style.setProperty(`--${edge}`, `${pixels}px`);
    }
    document.documentElement.append(still);
    const { left, top, right, bottom } = still.firstElementChild.getBoundingClientRect();
    still.remove();
    const [x, y] = [Math.max(0, Math.round(left)), Math.max(0, Math.round(top))];
    return {
      clip: { x, y, width: Math.round(right - left), height: Math.round(bottom - top) },
      isInside: left > -1 && top > -1 && right < innerWidth + 1 && bottom < innerHeight + 1,
    };
  }, kind);
  if (!isInside) {
    throw new Error(`The window does not hold all of ${name}: ${JSON.stringify(clip)}`);
  }
  const { width, height } = clip;
  const picture = sharp(await page.screenshot({ clip })).resize({ width, height });
  taken.push({ name, webp: await picture.webp({ quality, effort: 6 }).toBuffer() });
}

const PLACES = [
  { name: 'street', kind: 'street', at: 'entrance', path: '/', size: [1900, 780], quality: 70 },
  { name: 'street-upright', kind: 'street', at: 'entrance', path: '/', size: [700, 1300], quality: 70 },
  { name: 'hall', kind: 'hall', at: 'hall', path: '/hall', size: [1900, 689], quality: 60 },
  { name: 'hall-upright', kind: 'hall', at: 'hall', path: '/hall', size: [700, 1555], quality: 60 },
];
async function takePlace(place) {
  const page = await open(...place.size);
  if (place.at === 'entrance') {
    await page.route(/\/models\/(?!hall)/, () => {}); // A car that never comes is not missed, as one that fails would be.
  }
  await page.goto(`${site}${place.path}?quality=high`);
  await page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });
  await page.waitForFunction(() => window.__showroom?.covered.bottom === 0);
  await rest(page, place.at);
  await take(page, place);
  await page.close();
}
await Promise.all(PLACES.filter(isMissing).map(takePlace));

const { cars } = await (await fetch(`${site}/catalogue/catalogue.json`)).json();
const waiting = cars
  .flatMap(({ card: { slug }, optionGroups }) =>
    optionGroups
      .find(({ code }) => code === 'paint')
      .options.map(({ code }) => ({ name: `${slug}-${code}`, slug, paint: code, kind: 'car', quality: 70 })),
  )
  .filter(isMissing);

/** In the shape of the picture, 1000 pixels for a metre. Bars above and below give the car the middle of it. */
async function takeCars() {
  const page = await open(1740, 1460);
  for (let picture; (picture = waiting.shift()); ) {
    const { slug, paint } = picture;
    await page.goto(`${site}/cars/${slug}/configure?o=${paint}&quality=high`);
    await page.addStyleTag({
      content:
        'app-root { --bar: 375px !important; --last: 387px !important; --panel-width: 0px !important }' +
        'app-root > :not(app-showroom-canvas) { visibility: hidden !important }',
    });
    await page.waitForFunction(() => {
      const { top, right, bottom } = window.__showroom?.covered ?? {};
      return top === 375 && right <= 1 && Math.abs(bottom - 435) <= 1;
    });
    await rest(page, 'configure', slug);
    await take(page, picture);
  }
  await page.close();
}
await Promise.all([takeCars(), takeCars(), takeCars()]);

// In a narrow window it is the width that decides about the lens.
const narrow = await open(900, 760);
for (const { card } of cars) {
  await narrow.goto(`${site}/cars/${card.slug}?quality=low`);
  await narrow.waitForFunction((slug) => {
    const { arrived, place, covered } = window.__showroom ?? {};
    return arrived && place.slug === slug && covered.right > 100 && covered.bottom > 0;
  }, card.slug);
  await narrow.waitForTimeout(300);
  const { lens, covered } = await narrow.evaluate(() => window.__showroom);
  const aspect = (900 - covered.right) / (760 - covered.top - covered.bottom);
  console.log(`${card.slug} reaches ${(Math.tan((lens * Math.PI) / 360) * aspect).toFixed(4)}`);
}
await browser.close();

mkdirSync(folder, { recursive: true });
for (const { name, webp } of taken) {
  writeFileSync(new URL(`${name}.webp`, folder), webp);
  console.log(`stills/${version}/${name}.webp, ${Math.round(webp.length / 1000)} kB`);
}
if (taken.length === 0) console.log(`stills/${version} has every picture. A new look gets a new version.`);
