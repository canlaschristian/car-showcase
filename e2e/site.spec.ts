import { expect, test } from '@playwright/test';
import { apiAddress, commit } from './playwright.config';

const shortCommit = commit.slice(0, 7);

test.describe('the start page', () => {
  test('shows the project and the commit that is live', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
    await expect(page.getByText(`Commit ${shortCommit}`)).toBeVisible();
  });

  test('asks the API nothing, so that the database can sleep', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) {
        calls.push(request.url());
      }
    });
    await page.clock.install();

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
    await page.clock.runFor('10:00');

    expect(calls).toEqual([]);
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

    const response = await page.goto('/cars/anything');

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('lets browsers keep a model for a year', async ({ request }) => {
    const response = await request.get('/models/probe/v1/probe.glb');

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('asks search engines to leave the API alone, because every call wakes the database', async ({
    request,
  }) => {
    expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /api/');
  });

  test('passes on a call to the API, which reaches the database', async ({ request }) => {
    const response = await request.get('/api/v1/status');

    expect(await response.json()).toEqual({ api: 'ok', database: 'ok', commit: shortCommit });
  });

  test('passes on the description of the API', async ({ request }) => {
    const response = await request.get('/api/openapi/v1.json');

    expect(Object.keys((await response.json()).paths)).toContain('/api/v1/status');
  });
});

test('the API refuses a call that goes around the Worker', async ({ request }) => {
  expect((await request.get(`${apiAddress}/api/v1/status`)).status()).toBe(403);
});
