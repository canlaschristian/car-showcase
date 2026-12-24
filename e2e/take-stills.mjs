/**
 * Takes the still picture of every car, web/public/stills/<slug>.webp, for browsers that cannot draw in 3D: the car in
 * its bay, in the three-quarter view, with its standard options and without the page's own words.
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

const answer = await page.request.get(`${site}/catalogue/catalogue.json`);
for (const { card } of (await answer.json()).cars) {
  await page.goto(`${site}/cars/${card.slug}?quality=high`);
  // Without panels the car stands in the middle of the whole picture.
  await page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });
  await page.waitForFunction((slug) => {
    const { arrived, place, waiting, models, covered } = window.__showroom ?? {};
    return (
      arrived && place.slug === slug && waiting === 0 && covered.right + covered.bottom === 0 &&
      models.some((file) => file.startsWith(slug) && file.endsWith('hero.glb'))
    );
  }, card.slug);
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) break;
    await page.waitForTimeout(1000);
  }
  const { quality, problems, walls } = await page.evaluate(() => window.__showroom);
  if (quality !== 'high' || problems.length > 0 || walls.every(({ open }) => open < 1)) {
    throw new Error(`The hall is not whole: ${JSON.stringify({ quality, problems, walls })}`);
  }

  const png = (await page.screenshot()).toString('base64');
  const webp = await page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    canvas.getContext('2d').drawImage(picture, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
    return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(''));
  }, png);
  const file = fileURLToPath(new URL(`${card.slug}.webp`, folder));
  writeFileSync(file, Buffer.from(webp, 'base64'));
  console.log(`${file}, ${Math.round((webp.length * 0.75) / 1000)} kB`);
}
await browser.close();
