import { expect } from '@playwright/test';
import { standsAt, test } from './showroom';
import { apart, atRest, hold, Place, placeInPicture, placeOfStill, still, windows } from './still-pictures';

test.describe('the still picture of the street', () => {
  test('lies in every window where the engine draws the hall then', async ({ page }) => {
    const letTheHallCome = await hold(page, /\/models\//);
    await page.goto('/?quality=low');
    const pictures: Place[] = [];
    for (const [width, height] of windows) {
      await page.setViewportSize({ width, height });
      // The page writes down how much its words cover, and the picture keeps clear of them.
      const asTheWordsStand = () =>
        page.evaluate(() => {
          const top = document.querySelector('.invitation')!.getBoundingClientRect().top;
          const words = document.querySelector<HTMLElement>('.still.street')!.style.getPropertyValue('--bottom');
          return Math.abs(innerHeight - top - parseFloat(words));
        });
      await expect.poll(asTheWordsStand).toBeLessThan(1);
      const { shape, ...place } = await atRest(page, () => placeOfStill(page));
      for (const part of shape) expect(part, `${width} × ${height}`).toBeCloseTo(1, 2);
      pictures.push(place);
    }

    letTheHallCome();
    await standsAt(page, { at: 'entrance' });

    for (const [k, [width, height]] of windows.entries()) {
      await page.setViewportSize({ width, height });
      // Less than a pixel, and less than 1%.
      await expect
        .poll(async () => apart(await placeInPicture(page), pictures[k]), `${width} × ${height}`)
        .toBeLessThan(1);
    }
  });

  test('is there before the program, and moves no more than a little when the words come', async ({ page }) => {
    await page.route('**/models/**', () => {}); // The hall never comes.
    for (const [width, height] of windows) {
      const letTheProgramCome = await hold(page, /\/main[-.][^/]*$/);
      await page.setViewportSize({ width, height });
      await page.goto('/', { waitUntil: 'commit' });
      await expect(still(page, 'street').locator('img')).toBeVisible();
      const before = await placeOfStill(page);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);

      letTheProgramCome();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('app-still')).toHaveAttribute('style', /--bottom: [1-9]/);

      const after = await atRest(page, () => placeOfStill(page));
      expect(Math.abs(after.y - before.y), `${width} × ${height}`).toBeLessThan(6);
      await expect(still(page)).toHaveCount(1);
    }
  });

  test('gives way to the 3D hall, and does not come back', async ({ page }) => {
    const letTheHallCome = await hold(page, /\/models\//);
    await page.goto('/?quality=low');
    await expect(still(page, 'street')).toBeVisible();

    letTheHallCome();
    await standsAt(page, { at: 'entrance' });
    await expect(still(page)).toHaveCount(0);

    await page.getByRole('link', { name: 'How it works' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('link', { name: 'Open the hall' })).toBeVisible();
    await expect(still(page)).toHaveCount(0);
  });

  test('is not for whoever has been in the hall: they begin there', async ({ page }) => {
    await page.route(/\/main[-.][^/]*$/, () => {}); // Only what index.html does by itself.
    await page.addInitScript(() => localStorage.setItem('longhall.been-in-the-hall', 'yes'));

    await page.goto('/', { waitUntil: 'commit' });

    await expect(still(page, 'hall')).toBeVisible();
    await expect(still(page)).toHaveCount(1);
  });
});

test('says on the street how much of the hall has come, until it is there', async ({ page }) => {
  const letTheHallCome = await hold(page, /\/models\//);
  await page.goto('/?quality=low');
  const bar = page.getByRole('progressbar', { name: 'Loading the hall' });
  // Nothing yet. How large the files are stands in the catalogue file since the build.
  await expect(bar).toHaveAttribute('aria-valuetext', /^0\.0 of 0\.\d MB$/);
  await expect(page.locator('app-loading-screen p')).toHaveText(/Loading the hall\s*0\.0 of 0\.\d MB/);

  letTheHallCome();
  await standsAt(page, { at: 'entrance' });

  await expect(page.getByRole('progressbar')).toHaveCount(0);
});
