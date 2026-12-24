import { expect } from '@playwright/test';
import { dial, errorsOf, showroom, standsAt, test } from './showroom';

/**
 * The site as it is online, once a week (live.config.ts). Every other test runs on a page that was built a minute
 * before. So only this one sees what has changed at Cloudflare since the last deploy. It opens the hall and a car, and
 * not the configurator, which would wake the database.
 */
test.use({ viewport: { width: 640, height: 360 } });

test('the hall and a car open, and the database sleeps on', async ({ page }) => {
  const errors = errorsOf(page);
  const calls: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      calls.push(pathname);
    }
  });

  await page.goto('/hall?quality=low');
  await standsAt(page, { at: 'hall' });
  // The first car, whichever that is by then.
  const way = dial(page).getByRole('link').first();
  const name = (await way.innerText()).trim();
  await way.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await standsAt(page, { at: 'car', slug: new URL(page.url()).pathname.replace('/cars/', '') });

  expect((await showroom(page))?.problems).toEqual([]);
  expect(errors).toEqual([]);
  expect(calls).toEqual([]);
});

test('the pages to read are there', async ({ page }) => {
  const errors = errorsOf(page);

  await page.goto('/about');
  await expect(page.getByRole('main')).toContainText('not affiliated with or endorsed by any car maker');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Credits' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Credits' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();

  expect(errors).toEqual([]);
});
