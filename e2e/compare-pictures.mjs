/**
 * Takes the same ten pictures from two versions of the site, on High and on Low, and puts each pair side by side with
 * its difference, four times as strong. For a person who looks before the light, a model or Three.js changes: it stores
 * no picture in the repository, and no test asks it, because a wanted change is no fault (docs/adr/0010).
 *
 *   node e2e/compare-pictures.mjs <folder> [new site] [old site]
 *
 * The new site is http://localhost:4200 by default (npm start --prefix web), and the old one is the live site. The sheets
 * go into the folder, which should lie outside the repository. Edge draws both on the graphics card, without a window,
 * in about a minute. The page works from its catalogue file, and nothing asks the API, so the database can sleep.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const [folder, now = 'http://localhost:4200', before = 'https://longhall.dev'] = process.argv.slice(2);
if (!folder) {
  throw new Error('Where to? node e2e/compare-pictures.mjs <folder> [new site] [old site]');
}
mkdirSync(folder, { recursive: true });
const SIZE = { width: 1280, height: 720 };
/** How much stronger the difference is drawn, and from which step of 255 on a pixel counts as another one. */
const DRAWN = 4;
const COUNTS = 8;

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

/**
 * The street, the doorway, the first and the last stop, every car at its first view, and the tail lights of one. The
 * street comes first, because whoever has stood in the hall starts there at "/", and the doorway before the stops.
 */
async function picturesOf(site) {
  const answer = await fetch(`${site}/catalogue/catalogue.json`);
  const { cars } = await answer.json();
  return [
    { name: 'street', path: '/' },
    { name: 'doorway', path: '/hall' },
    { name: 'first-stop', stop: 1 },
    { name: 'last-stop', stop: cars.length },
    ...cars.map(({ card }) => ({ name: card.slug, path: `/cars/${card.slug}`, slug: card.slug })),
    { name: 'rear', path: `/cars/${cars[0].card.slug}/configure?v=rear`, slug: cars[0].card.slug },
  ];
}

/** Waits until everything that the picture needs is there and the engine draws no more frames. */
async function rest(page, slug) {
  await page.waitForFunction((slug) => {
    const { arrived, waiting, models } = window.__showroom ?? {};
    const detailed = models?.some((file) => file.startsWith(slug ?? '-') && !file.endsWith('far.glb'));
    return arrived && waiting === 0 && (!slug || detailed);
  }, slug ?? null);
  for (let last = -1, frames; ; last = frames) {
    frames = await page.evaluate(() => window.__showroom.frames);
    if (frames === last) return;
    await page.waitForTimeout(400);
  }
}

/** All pictures of one site on one level, by one visitor who comes for the first time. */
async function take(site, level) {
  const context = await browser.newContext({ viewport: SIZE, bypassCSP: true });
  const page = await context.newPage();
  await page.route('**/api/**', (route) => route.abort());
  const pictures = new Map();
  for (const { name, path, stop, slug } of await picturesOf(site)) {
    if (path) {
      await page.goto(`${site}${path}${path.includes('?') ? '&' : '?'}quality=${level}`);
      await rest(page, slug);
      // Only the canvas, and nothing covers it: two versions with other panels show the same part of the hall.
      await page.addStyleTag({ content: 'app-root > :not(app-showroom-canvas) { display: none !important }' });
      await page.waitForFunction(() => {
        const { top = 0, right, bottom } = window.__showroom.covered;
        return top + right + bottom === 0;
      });
    }
    // One step after the other, as a visitor walks.
    for (let at; stop && (at = await page.evaluate(() => window.__showroom.hallPosition)) < stop; ) {
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((to) => window.__showroom.hallPosition === to, at + 1);
    }
    await rest(page, slug);
    pictures.set(name, (await page.screenshot()).toString('base64'));
  }
  await context.close();
  return pictures;
}

/** Both pictures and their difference on one sheet, and how much they differ. */
async function compare(page, one, other, title) {
  return page.evaluate(
    async ({ one, other, title, DRAWN, COUNTS }) => {
      const read = async (data) =>
        createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const [before, now] = await Promise.all([read(one), read(other)]);
      const { width, height } = before;
      const pixels = (picture) => {
        const context = new OffscreenCanvas(width, height).getContext('2d');
        context.drawImage(picture, 0, 0);
        return context.getImageData(0, 0, width, height);
      };
      const [from, to] = [pixels(before), pixels(now)];
      let sum = 0;
      let others = 0;
      for (let i = 0; i < from.data.length; i += 4) {
        const off = [0, 1, 2].map((k) => Math.abs(from.data[i + k] - to.data[i + k]));
        sum += Math.max(...off);
        others += Math.max(...off) >= COUNTS ? 1 : 0;
        off.forEach((value, k) => (from.data[i + k] = Math.min(255, value * DRAWN)));
      }
      const difference = new OffscreenCanvas(width, height);
      difference.getContext('2d').putImageData(from, 0, 0);
      const sheet = new OffscreenCanvas(width * 1.5, height / 2 + 28);
      const context = sheet.getContext('2d');
      context.fillStyle = '#07080a';
      context.fillRect(0, 0, sheet.width, sheet.height);
      context.fillStyle = '#eceef1';
      context.font = '16px sans-serif';
      [before, now, difference].forEach((picture, k) => {
        const words = [`${title}, before`, 'now', `difference × ${DRAWN}`][k];
        context.fillText(words, (k * width) / 2 + 8, 19);
        context.drawImage(picture, (k * width) / 2, 28, width / 2, height / 2);
      });
      const blob = await sheet.convertToBlob({ type: 'image/webp', quality: 0.9 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const count = from.data.length / 4;
      return {
        sheet: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')),
        mean: sum / count,
        share: others / count,
      };
    },
    { one, other, title, DRAWN, COUNTS },
  );
}

try {
  const levels = ['high', 'low'];
  const taken = await Promise.all(
    levels.flatMap((level) => [take(before, level), take(now, level)]),
  );
  const page = await browser.newPage();
  const results = [];
  for (const [index, level] of levels.entries()) {
    const [old, fresh] = taken.slice(index * 2, index * 2 + 2);
    for (const [name, picture] of fresh) {
      if (!old.has(name)) {
        console.log(`${name}: only the new site has it`);
        continue;
      }
      const { sheet, mean, share } = await compare(page, old.get(name), picture, `${name}, ${level}`);
      writeFileSync(join(folder, `${name}-${level}.webp`), Buffer.from(sheet, 'base64'));
      results.push({ name: `${name}, ${level}`, mean, share });
    }
  }
  console.log(`Mean difference of a pixel in steps of 255, and the share that differs by ${COUNTS} or more:`);
  for (const { name, mean, share } of results.sort((one, other) => other.mean - one.mean)) {
    console.log(`  ${name.padEnd(36)} ${mean.toFixed(2).padStart(6)}  ${(share * 100).toFixed(1).padStart(5)}%`);
  }
  console.log(`The sheets are in ${resolve(folder)}`);
} finally {
  await browser.close();
}
