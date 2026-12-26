import { expect } from '@playwright/test';
import { MARKS } from '../web/src/showroom/contract';
import { siteAddress } from './playwright.config';
import { dial, errorsOf, showroom, standsAt, test } from './showroom';

/**
 * The site as it is online, once a week (live.config.ts). Every other test runs on a page that was built a minute
 * before. So only this one sees what has changed at Cloudflare since the last deploy. It opens the hall and a car, and
 * not the configurator, which would wake the database.
 *
 * It runs with those other tests too, on their page. Otherwise a change that it does not expect would show only when it
 * is online.
 */
test.use({ viewport: { width: 640, height: 360 } });

// None of these is a visit that the site should count (web/src/app/core/notes.ts). Chromium says by itself that a
// program steers it, and this says it in every browser.
test.beforeEach(({ context }) =>
  context.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => true })),
);

/** 1.6 Mbit/s with 150 ms there and back, which is the slow 4G of Lighthouse. */
const slowLine = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 };

/**
 * By when all files of the hall's first picture have to be here on that line. They had 2.16 MB on 25 December 2026,
 * which take 10.8 s, and may grow by a third, to 14.4 s. On top of that come five ways there and back, and the
 * unpacking: 1.3 s on a desktop, and 2.4 s with its processor four times slower.
 */
const mostSeconds = 16;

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
  // Not its innerText: where the names have little room, the maker is there for screen readers only, and Safari's engine
  // leaves out the space behind it.
  const name = (await way.textContent())!.trim();
  await way.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await standsAt(page, { at: 'car', slug: new URL(page.url()).pathname.replace('/cars/', '') });

  expect((await showroom(page))?.problems).toEqual([]);
  expect(errors).toEqual([]);
  expect(calls).toEqual([]);
});

// Not when the picture shows: GitHub's machines have no graphics card, so that would tell how fast their processor is.
test('on a slow line the files of the first picture come in time', async ({ page, context, browserName, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can play a slow line.');
  test.skip(baseURL === siteAddress, 'Only online are the files as small as a visitor gets them.');
  // Whatever the hall may ask the API one day: this check does not wake the database.
  await page.route('**/api/**', (route) => route.abort());
  const line = await context.newCDPSession(page);
  await line.send('Network.enable');
  await line.send('Network.emulateNetworkConditions', slowLine);

  await page.goto('/hall?quality=low');
  const came = await page.waitForFunction((name) => performance.getEntriesByName(name)[0]?.startTime, MARKS.files);

  const seconds = Math.round((await came.jsonValue())! / 100) / 10;
  expect(seconds, 'seconds until every file was here').toBeLessThan(mostSeconds);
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
