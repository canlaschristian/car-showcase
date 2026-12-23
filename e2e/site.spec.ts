import { expect, test } from '@playwright/test';
import { apiAddress, commit } from './playwright.config';

const shortCommit = commit.slice(0, 7);

test.describe('the start page', () => {
  // That it asks the API nothing, as the hall and the cars do, so that the database can sleep, cars.spec.ts shows on
  // the way through them.
  test('is the street before the hall, with one headline and one button, and shows the commit that is live', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page).toHaveURL('/');
    await expect(page).toHaveTitle('Longhall');
    await expect(page.getByRole('heading')).toHaveText('Walk in, pick a car, make it yours.');
    await expect(page.getByRole('main').getByRole('link')).toHaveText('Open the hall');
    await expect(page.getByText(`Commit ${shortCommit}`)).toBeVisible();
  });
});

test.describe('the Worker', () => {
  test('answers 404 for a missing model, also in the address bar', async ({ page, request }) => {
    expect((await request.get('/models/missing.glb')).status()).toBe(404);
    expect((await page.goto('/models/missing.glb'))?.status()).toBe(404);
  });

  test('opens the app for an address inside it', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

    const response = await page.goto('/cars/porsche-911-turbo-1975/configure');

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Porsche 911 Turbo' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('lets browsers ask for the catalogue file again, because each deploy can change it', async ({
    request,
  }) => {
    const response = await request.get('/catalogue/catalogue.json');

    expect(response.headers()['cache-control']).toBe('public, max-age=0, must-revalidate');
  });

  test('lets browsers keep a model for a year', async ({ request }) => {
    const response = await request.get('/models/probe/v1/probe.glb');

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('lets browsers keep the typeface for a year, or a page would open in another one on every visit', async ({
    page,
  }) => {
    const file = page.waitForResponse(/\/mona-sans-latin-wdth[^/]*\.woff2$/);
    await page.goto('/credits');

    const response = await file;
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    // The build names the file after its content, so a new version is another file.
    expect(response.url()).toMatch(/-[A-Z0-9]{8}\.woff2$/);
  });

  test('asks search engines to leave the API alone, because every call wakes the database', async ({
    request,
  }) => {
    expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /api/');
  });

  test('gives every address a title, a text and a picture for chats, whose programs run no JavaScript', async ({
    page,
    request,
  }) => {
    await page.goto('/credits');
    for (const address of ['/', '/b/7kq2m9xt', '/cars/bmw-m3-1986/configure?v=side']) {
      const html = await (await request.get(address)).text();
      const tags: Record<string, string> = await page.evaluate((html) => {
        const { head } = new DOMParser().parseFromString(html, 'text/html');
        const metas = [...head.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')];
        return Object.fromEntries(
          metas.map((meta) => [meta.getAttribute('property') ?? meta.getAttribute('name'), meta.getAttribute('content')]),
        );
      }, html);

      expect(tags, address).toEqual({
        'og:type': 'website',
        'og:site_name': 'Longhall',
        'og:title': 'A car showroom in 3D',
        'og:description':
          'Walk through the hall, choose the paint, the rims and the lights of a car, and share what you built.',
        'og:image': expect.stringMatching(/^https:\/\/longhall\.dev\/preview\/hall-v\d+\.jpg$/),
        'og:image:type': 'image/jpeg',
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': expect.stringContaining('hall'),
        'twitter:card': 'summary_large_image',
      });
      const { pathname } = new URL(tags['og:image']);
      const picture = await request.get(pathname);
      expect(picture.headers()['content-type']).toBe('image/jpeg');
      // Some chats show no picture above 300 kB.
      expect((await picture.body()).length).toBeLessThan(300_000);
      const size = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, pathname);
      expect(size).toEqual([1200, 630]);
    }
  });

  test('passes on a call to the API, which reaches the database', async ({ request }) => {
    const response = await request.get('/api/v1/status');

    expect(await response.json()).toEqual({ api: 'ok', database: 'ok', commit: shortCommit });
  });

  test('passes on the description of the API', async ({ request }) => {
    const response = await request.get('/api/openapi/v1.json');

    expect(Object.keys((await response.json()).paths)).toContain('/api/v1/status');
  });

  test('passes on the tag, so that a browser loads the catalogue only once', async ({
    request,
  }) => {
    const first = await request.get('/api/v1/showroom');
    expect(first.status()).toBe(200);

    const second = await request.get('/api/v1/showroom', {
      headers: { 'If-None-Match': first.headers()['etag'] },
    });

    expect(second.status()).toBe(304);
  });

  test('passes on the reference page, which asks no other server for anything', async ({
    page,
    baseURL,
  }) => {
    const others: string[] = [];
    page.on('request', (request) => {
      const { protocol, origin } = new URL(request.url());
      if (protocol.startsWith('http') && origin !== baseURL) {
        others.push(request.url());
      }
    });

    await page.goto('/api/docs');
    await expect(page.getByRole('heading', { name: 'Longhall API' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Figures, views and options' })).toBeVisible();

    const answer = page.waitForResponse((response) => response.url().includes('/api/v1/showroom'));
    await page.getByRole('button', { name: 'Test Request (get /api/v1/showroom)' }).click();
    await page.getByRole('button', { name: 'Send Request' }).click();

    expect((await answer).status()).toBe(200);
    await page.waitForLoadState('networkidle');

    expect(others).toEqual([]);
  });
});

test('the API refuses a call that goes around the Worker', async ({ request }) => {
  expect((await request.get(`${apiAddress}/api/v1/status`)).status()).toBe(403);
});
