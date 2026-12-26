/**
 * Takes the pictures of the cars that a page or a chat shows without the hall, into web/public/preview/cars-<version>/:
 * every car in each of its paints, <slug>-<code of the paint>.jpg, in the three-quarter view before its light wall, and
 * the hall from its doorway, hall.webp, for the top of a page. None of the page's own words is in them. Each picture of
 * a car also gets a small one, small/<slug>-<code of the paint>.webp, for a list of cars.
 *
 *   node e2e/car-pictures.mjs <version> [site]
 *
 * The site is http://localhost:4200 by default (npm start --prefix web), with the catalogue file of today. Edge draws it
 * on the graphics card, without a window. Chats keep their copy of a picture for weeks, so the script never writes over
 * a file: it takes what is missing in the folder, such as the pictures of a new paint. When the hall, a car or a paint
 * looks different, all of them get a new version, which web/src/app/data/car-pictures.ts names.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// The pipeline of the models has the library for pictures.
const sharp = createRequire(new URL('../assets/pipeline/package.json', import.meta.url))('sharp');

const [version, site = 'http://localhost:4200'] = process.argv.slice(2);
if (!/^v\d+$/.test(version ?? '')) {
  throw new Error('Which version? node e2e/car-pictures.mjs v1 [site]');
}
const folder = new URL(`../web/public/preview/cars-${version}/`, import.meta.url);
mkdirSync(new URL('small/', folder), { recursive: true });
const isMissing = (name) => !existsSync(new URL(name, folder));

const VIEW = 'three-quarter';
/** The size that chats ask for, and a wide and low one for the whole width of a page. */
const CAR = { width: 1200, height: 630 };
const HALL = { width: 1920, height: 704 };
/** The part of a picture that a list shows, the car and a little of its wall, and twice the size at which it does. */
const NEAR = { left: 240, top: 150, width: 760, height: 443 };
const SMALL = { width: 192, height: 112 };

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

/** A window of this size. It draws everything twice as large: made smaller again, the edges of a car are smooth. */
async function open(viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  // The page works from its file without the API, and the database can sleep.
  await page.route('**/api/**', (route) => route.abort());
  return page;
}

/** Goes to an address, waits until everything has come and stands still, and tells what the picture shows then. */
async function visit(page, address, place) {
  await page.goto(`${site}${address}`);
  // Without the bar and the panels the car stands in the middle of the whole picture.
  await page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });
  await page.waitForFunction(({ at, slug, view }) => {
    const { arrived, place, waiting, models, covered } = window.__showroom ?? {};
    return (
      arrived && place.at === at && place.slug === slug && place.view?.code === view &&
      waiting === 0 && covered.top + covered.right + covered.bottom === 0 &&
      (!slug || models.some((file) => file.startsWith(slug) && file.endsWith('hero.glb')))
    );
  }, place);
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) break;
    await page.waitForTimeout(1000);
  }
  const { quality, problems, walls, colors } = await page.evaluate(() => window.__showroom);
  const dark = walls.filter(({ open }) => open < 1);
  // In the hall every wall is lit, and at a car its own.
  if (quality !== 'high' || problems.length > 0 || dark.length > (place.slug ? walls.length - 1 : 0)) {
    throw new Error(`The hall is not whole at ${address}: ${JSON.stringify({ quality, problems, walls })}`);
  }
  return { walls, colors };
}

let taken = 0;
async function save(page, name, encode) {
  const picture = await encode(sharp(await page.screenshot()).resize(page.viewportSize())).toBuffer();
  writeFileSync(new URL(name, folder), picture);
  taken += 1;
  console.log(`cars-${version}/${name}, ${Math.round(picture.length / 1000)} kB`);
}

if (isMissing('hall.webp')) {
  const page = await open(HALL);
  await visit(page, '/hall?quality=high', { at: 'hall' });
  await save(page, 'hall.webp', (picture) => picture.webp({ quality: 75, effort: 6 }));
}

const page = await open(CAR);
const answer = await page.request.get(`${site}/catalogue/catalogue.json`);
const { showroom, cars } = await answer.json();
for (const { card, optionGroups } of cars) {
  const { slug } = card;
  const { anchor } = showroom.bays.find(({ car }) => car.slug === slug);
  const paints = optionGroups.find(({ code }) => code === 'paint')?.options ?? [];
  for (const { code, effects } of paints.filter((paint) => isMissing(`${slug}-${paint.code}.jpg`))) {
    const address = `/cars/${slug}/configure?v=${VIEW}&o=${code}&quality=high`;
    const { walls, colors } = await visit(page, address, { at: 'configure', slug, view: VIEW });
    // The paint and the wall glide to their colours. The last frame has to show those of the catalogue.
    const wall = walls.find(({ bay }) => bay === anchor);
    const shown = { material: colors[slug], wall: { Light_Wall: wall.color } };
    for (const { targetKind, targetName, color } of effects) {
      if (color && shown[targetKind]?.[targetName] !== color.toLowerCase()) {
        throw new Error(`${targetName} is not ${color} at ${address}: ${JSON.stringify(shown)}`);
      }
    }
    await save(page, `${slug}-${code}.jpg`, (picture) => picture.jpeg({ quality: 86, mozjpeg: true }));
  }
}
await browser.close();

for (const name of readdirSync(folder).filter((file) => file.endsWith('.jpg'))) {
  const small = `small/${name.replace('.jpg', '.webp')}`;
  if (isMissing(small)) {
    const picture = sharp(fileURLToPath(new URL(name, folder))).extract(NEAR).resize(SMALL);
    await picture.webp({ quality: 72, effort: 6 }).toFile(fileURLToPath(new URL(small, folder)));
    taken += 1;
    console.log(`cars-${version}/${small}`);
  }
}
if (taken === 0) console.log(`cars-${version} has every picture. A new look gets a new version.`);
