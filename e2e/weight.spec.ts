import { gzipSync } from 'node:zlib';
import { expect, Page } from '@playwright/test';
import { cars } from './catalogue';
import { standsAt, test } from './showroom';

/** The budget of the whole page, in bytes (section 3.6 of PLAN.md). 1 MB is 1,000,000 bytes. */
const budget = { firstView: 4_500_000, everyCar: 26_000_000, code: 500_000 };
/** The still pictures of the street come first of all, and a visitor on a slow line sees nothing until then. */
const stills = { 'street.webp': 45_000, 'street-upright.webp': 30_000 };

test.use({ viewport: { width: 640, height: 360 } });

interface Weight {
  path: string;
  bytes: number;
}

/**
 * Weighs every file that the page loads from now on. Cloudflare compresses text, mostly better than gzip does it here.
 * The build packs the models (web/tools/pack-models.mjs), and the pictures and the typeface are compressed already.
 */
function weigh(page: Page): () => Promise<Weight[]> {
  const files: Promise<Weight>[] = [];
  page.on('response', (response) => {
    const { pathname, protocol } = new URL(response.url());
    if (protocol.startsWith('http')) {
      const isText = /^text|json|javascript|svg/.test(response.headers()['content-type'] ?? '');
      files.push(
        response.body().then((body) => ({ path: pathname, bytes: isText ? gzipSync(body).length : body.length })),
      );
    }
  });
  return () => Promise.all(files);
}

const sum = (files: Weight[]) => files.reduce((total, { bytes }) => total + bytes, 0);

test('the first view, the program and a visit to every car weigh no more than they may', async ({ page, request }) => {
  const weighed = weigh(page);
  await page.goto('/?quality=low');
  await standsAt(page, { at: 'entrance' });

  // The detailed models come later, while the visitor looks at the street.
  const files = (await weighed()).filter(({ path }) => !/\/(hero|lite)\.glb\.gz$/.test(path));
  const code = files.filter(({ path }) => !/^\/(models|media)\//.test(path));
  // Nothing is missing, or the sum would say nothing.
  const paths = files.map(({ path }) => path).join(' ');
  for (const part of ['hall.glb.gz', 'light.webp', 'walls.webp', '.woff2', 'catalogue.json', '/main-', '/styles-']) {
    expect(paths).toContain(part);
  }
  expect(files.filter(({ path }) => path.endsWith('/far.glb.gz'))).toHaveLength(cars.length);

  const detailed = await Promise.all(
    cars.map(async (car): Promise<Weight> => {
      const path = `/models/${car.files}/hero.glb.gz`;
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      return { path, bytes: (await response.body()).length };
    }),
  );
  const weights = { firstView: sum(files), everyCar: sum(files) + sum(detailed), code: sum(code) };
  console.log(weights);
  expect(weights.code).toBeLessThan(budget.code);
  expect(weights.firstView).toBeLessThan(budget.firstView);
  expect(weights.everyCar).toBeLessThan(budget.everyCar);
});

test('the still pictures of the street are light enough to come before everything else', async ({ request }) => {
  for (const [name, most] of Object.entries(stills)) {
    const response = await request.get(`/stills/${name}`);
    expect(response.status(), name).toBe(200);
    expect((await response.body()).length, name).toBeLessThan(most);
  }
});
