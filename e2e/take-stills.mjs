/**
 * Takes the still pictures in web/public/stills/:
 *
 * - <slug>.webp, one of every car, for browsers that cannot draw in 3D: the car in its bay, in the three-quarter view,
 *   with its standard options and without the page's own words.
 * - street.webp and street-upright.webp, the street before the hall, which web/src/index.html shows until the 3D hall
 *   has come: without the page's words, and without cars, because the first picture of the street has none yet.
 *
 *   node e2e/take-stills.mjs [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web), with the catalogue file of today. Edge draws it
 * on the graphics card, without a window. Take them again when the hall, a car or its standard options look different.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const [site = 'http://localhost:4200'] = process.argv.slice(2);
const folder = new URL('../web/public/stills/', import.meta.url);
mkdirSync(folder, { recursive: true });

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
// Between the shapes of what the panels leave free on a phone and on a desktop. The page cuts off the rest.
// Without the content policy, which would forbid the page to read its own screenshot again.
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, bypassCSP: true });
// The page works from its file without the API, and the database can sleep.
await page.route('**/api/**', (route) => route.abort());

/** Without its panels the page leaves the whole picture to the engine. */
const hideThePage = () =>
  page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });

/** Waits until the engine draws no more frames: whatever moved has come to rest. */
async function rest() {
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) break;
    await page.waitForTimeout(1000);
  }
}

/** Every picture until the last one is taken: npm start loads the page again whenever a file in web/public/ changes. */
const taken = [];

/** Takes the picture, or a part of it. */
async function take(name, quality, clip) {
  const png = (await page.screenshot({ clip })).toString('base64');
  const webp = await page.evaluate(
    async ([data, quality]) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      canvas.getContext('2d').drawImage(picture, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
      return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(''));
    },
    [png, quality],
  );
  taken.push({ file: fileURLToPath(new URL(`${name}.webp`, folder)), webp: Buffer.from(webp, 'base64') });
}

// The street first, in two shapes of window: the page cuts each of them out of the picture where it lays it later.
await page.route(/\/models\/(?!hall)/, () => {}); // A car that never comes is not missed, as one that fails would be.
for (const [name, viewport] of [
  ['street', { width: 1900, height: 780 }],
  ['street-upright', { width: 700, height: 1300 }],
]) {
  await page.setViewportSize(viewport);
  await page.goto(`${site}/?quality=high`);
  await hideThePage();
  await page.waitForFunction(() => {
    const { arrived, place, covered } = window.__showroom ?? {};
    return arrived && place.at === 'entrance' && covered.bottom === 0;
  });
  await rest();
  const clip = await page.evaluate(() => {
    const still = document.importNode(document.getElementById('street').content, true).firstElementChild;
    still.style.setProperty('--words', '0px');
    document.documentElement.append(still);
    const { x, y, width, height } = still.querySelector('img').getBoundingClientRect();
    still.remove();
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  });
  await take(name, 0.7, clip);
}
await page.unroute(/\/models\/(?!hall)/);
await page.setViewportSize({ width: 1600, height: 1200 });

const answer = await page.request.get(`${site}/catalogue/catalogue.json`);
for (const { card } of (await answer.json()).cars) {
  await page.goto(`${site}/cars/${card.slug}?quality=high`);
  await hideThePage();
  await page.waitForFunction((slug) => {
    const { arrived, place, waiting, models, covered } = window.__showroom ?? {};
    return (
      arrived && place.slug === slug && waiting === 0 &&
      covered.top + covered.right + covered.bottom === 0 &&
      models.some((file) => file.startsWith(slug) && file.endsWith('hero.glb'))
    );
  }, card.slug);
  await rest();
  const { quality, problems, walls } = await page.evaluate(() => window.__showroom);
  if (quality !== 'high' || problems.length > 0 || walls.every(({ open }) => open < 1)) {
    throw new Error(`The hall is not whole: ${JSON.stringify({ quality, problems, walls })}`);
  }
  await take(card.slug, 0.8);
}
await browser.close();

for (const { file, webp } of taken) {
  writeFileSync(file, webp);
  console.log(`${file}, ${Math.round(webp.length / 1000)} kB`);
}
