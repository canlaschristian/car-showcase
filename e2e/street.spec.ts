import { expect, Page } from '@playwright/test';
import { showroom, standsAt, test } from './showroom';

/** Windows of computers, a tablet and phones, upright and on their side. */
const windows = [[1366, 650], [1920, 950], [2560, 1300], [768, 1024], [390, 664], [320, 568], [844, 390]] as const;

/** The still picture of the street, which index.html shows until the 3D hall is there. */
const still = (page: Page) => page.locator('.street-still');

/** Keeps files of the page back until the test lets them come. */
async function hold(page: Page, files: RegExp): Promise<() => void> {
  let letThemCome: () => void = () => undefined;
  const late = new Promise<void>((resolve) => (letThemCome = resolve));
  await page.route(files, async (route) => {
    await late;
    await route.continue();
  });
  return letThemCome;
}

/**
 * Where the still picture shows the hall: the height of the point that the camera looks at, and how many pixels a metre
 * takes on a wall one metre before the camera. The styles of index.html say which part of that wall the picture holds.
 */
const placeOf = (page: Page) =>
  still(page)
    .locator('img')
    .evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const { x, y, width, height } = image.getBoundingClientRect();
      const [across, above, below] = ['--across', '--above', '--below'].map((name) =>
        parseFloat(getComputedStyle(image).getPropertyValue(name)),
      );
      const metre = width / (2 * across);
      return {
        metre,
        middle: y + above * metre,
        // As the styles have it, and as somebody has cut it out (take-stills.mjs).
        shape: [width / height, image.naturalWidth / image.naturalHeight, (2 * across) / (above + below)],
        aside: x + width / 2 - innerWidth / 2,
      };
    });

test.describe('the still picture of the street', () => {
  test('lies in every window where the engine draws the hall then', async ({ page }) => {
    const letTheHallCome = await hold(page, /\/models\//);
    await page.goto('/?quality=low');
    const pictures: Awaited<ReturnType<typeof placeOf>>[] = [];
    for (const [width, height] of windows) {
      await page.setViewportSize({ width, height });
      // The page writes down how much its words cover, and the picture keeps clear of them.
      const asTheWordsStand = () =>
        page.evaluate(() => {
          const top = document.querySelector('.invitation')!.getBoundingClientRect().top;
          const words = document.querySelector<HTMLElement>('.street-still')!.style.getPropertyValue('--words');
          return Math.abs(innerHeight - top - parseFloat(words));
        });
      await expect.poll(asTheWordsStand).toBeLessThan(1);
      const picture = await placeOf(page);
      expect(Math.abs(picture.aside), `${width} × ${height}`).toBeLessThan(1);
      const [shown, taken, said] = picture.shape;
      expect(shown / said, `${width} × ${height}`).toBeCloseTo(1, 2);
      expect(taken / said, `${width} × ${height}`).toBeCloseTo(1, 2);
      pictures.push(picture);
    }

    letTheHallCome();
    await standsAt(page, { at: 'entrance' });

    for (const [k, [width, height]] of windows.entries()) {
      await page.setViewportSize({ width, height });
      const drawn = async () => {
        const { lens, covered } = (await showroom(page))!;
        const middle = (height - covered.bottom) / 2;
        const metre = middle / Math.tan((lens * Math.PI) / 360);
        return Math.max(Math.abs(middle - pictures[k].middle), 100 * Math.abs(metre / pictures[k].metre - 1));
      };
      // Less than a pixel, and less than 1%.
      await expect.poll(drawn, `${width} × ${height}`).toBeLessThan(1);
    }
  });

  test('is there before the program, and moves no more than a little when the words come', async ({ page }) => {
    await page.route('**/models/**', () => {}); // The hall never comes.
    for (const [width, height] of windows) {
      const letTheProgramCome = await hold(page, /\/main[-.][^/]*$/);
      await page.setViewportSize({ width, height });
      await page.goto('/', { waitUntil: 'commit' });
      await expect(still(page).locator('img')).toBeVisible();
      const before = await placeOf(page);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);

      letTheProgramCome();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('app-street-still')).toHaveAttribute('style', /--words: [1-9]/);

      const after = await placeOf(page);
      expect(Math.abs(after.middle - before.middle), `${width} × ${height}`).toBeLessThan(6);
      await expect(still(page)).toHaveCount(1);
    }
  });

  test('gives way to the 3D hall, and does not come back', async ({ page }) => {
    const letTheHallCome = await hold(page, /\/models\//);
    await page.goto('/?quality=low');
    await expect(still(page)).toBeVisible();

    letTheHallCome();
    await standsAt(page, { at: 'entrance' });
    await expect(still(page)).toHaveCount(0);

    await page.getByRole('link', { name: 'How it works' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('link', { name: 'Open the hall' })).toBeVisible();
    await expect(still(page)).toHaveCount(0);
  });

  test('is not for whoever starts in another place', async ({ page }) => {
    await page.route(/\/main[-.][^/]*$/, () => {}); // Only what index.html does by itself.
    for (const address of ['/hall', '/credits']) {
      await page.goto(address, { waitUntil: 'commit' });
      await expect(page.locator('app-root')).toBeAttached();
      await expect(still(page), address).toHaveCount(0);
    }

    // The page has let them into the hall before, and does so again.
    await page.evaluate(() => localStorage.setItem('longhall.been-in-the-hall', 'yes'));
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('app-root')).toBeAttached();
    await expect(still(page)).toHaveCount(0);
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
