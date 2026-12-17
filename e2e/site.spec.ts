import { expect, test, type Page } from '@playwright/test';
import { apiAddress, commit } from './playwright.config';

/** What the status line says about the API, the database or the commit. */
const status = (page: Page, name: 'API' | 'Database' | 'Commit') =>
  page
    .getByRole('status')
    .locator('dl > div')
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator('dd');

test.describe('the page', () => {
  test('shows that API and database are ok, and the commit that is live', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
    await expect(status(page, 'API')).toHaveText('ok');
    await expect(status(page, 'Database')).toHaveText('ok');
    await expect(status(page, 'Commit')).toHaveText(commit.slice(0, 7));
  });

  test('says so when the API cannot be reached', async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort());

    await page.goto('/');

    await expect(status(page, 'API')).toHaveText('not reachable');
    await expect(status(page, 'Database')).toHaveText('unknown');
  });

  test('waits for a sleeping database and then shows that it is ok', async ({ page }) => {
    await page.clock.install();
    await page.route(
      '**/api/v1/status',
      (route) =>
        route.fulfill({ json: { api: 'ok', database: 'waking', commit: commit.slice(0, 7) } }),
      { times: 1 },
    );

    await page.goto('/');
    await page.clock.runFor(1_000);
    await expect(status(page, 'Database')).toHaveText('waking up');

    await page.clock.runFor(5_000);
    await expect(status(page, 'Database')).toHaveText('ok');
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
    await expect(status(page, 'API')).toHaveText('ok');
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

  test('passes on the description of the API', async ({ request }) => {
    const response = await request.get('/api/openapi/v1.json');

    expect(Object.keys((await response.json()).paths)).toContain('/api/v1/status');
  });
});

test('the API refuses a call that goes around the Worker', async ({ request }) => {
  expect((await request.get(`${apiAddress}/api/v1/status`)).status()).toBe(403);
});
