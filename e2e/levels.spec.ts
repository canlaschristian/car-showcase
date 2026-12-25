import { expect, Page } from '@playwright/test';
import { cars, modelsAt } from './catalogue';
import {
  arrival,
  atRest,
  hallAtRest,
  showroom,
  ShowroomState,
  standsAt,
  test,
  viewButton,
  withOnly,
} from './showroom';

/** One car is enough for a level, and much quicker without a graphics card. */
const one = cars.slice(0, 1);
test.beforeEach(({ page }) => withOnly(page, one));

/** Notes every level that the engine is on from now on, one after another. A level may last only for some frames. */
async function recordLevels(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const levels: string[] = [];
    const record = () => {
      const level = (window as { __showroom?: ShowroomState }).__showroom?.quality;
      if (level && level !== levels.at(-1)) {
        levels.push(level);
      }
      requestAnimationFrame(record);
    };
    (window as { __levels?: string[] }).__levels = levels;
    record();
  });
  return () => page.evaluate(() => (window as { __levels?: string[] }).__levels ?? []);
}

/**
 * The graphics card drops everything that it held for the page, as a phone's does that runs out of memory. The browser
 * brings it back only when the test asks for that.
 */
const dropThePicture = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    (window as { __card?: WEBGL_lose_context }).__card = card;
    card.loseContext();
  });
const bringItBack = (page: Page) =>
  page.evaluate(() => (window as { __card?: WEBGL_lose_context }).__card!.restoreContext());
/** Drops it, and lets the time pass in which the browser could bring it back. The page needs a clock of the test. */
const dropItForGood = async (page: Page) => {
  await dropThePicture(page);
  await page.clock.fastForward(11_000);
};

const photo = (page: Page) =>
  page.getByRole('img', { name: `${one[0].name}, ${one[0].views[0].label.toLowerCase()} view` });
const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const level = (page: Page, name: string) => menu(page).getByRole('radio', { name });

test.describe('on a touch screen', () => {
  // Two pixels for each point, so that Medium draws more than twice as many as Low.
  test.use({ viewport: { width: 320, height: 420 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test('the hall starts on Medium, drops to Low because it is too slow, and goes by the menu after that', async ({
    page,
  }) => {
    const levels = await recordLevels(page);
    await page.goto('/hall');
    await arrival(page);
    // The car of a phone, on Medium as on Low.
    await hallAtRest(page, modelsAt(1, 'lite', one));

    // A little to and fro in the hall, over and over. Without a graphics card every picture of it takes too long. It is
    // too little to lead to the car, so the camera comes to rest in between: some work waits for that, and until it is
    // done no picture counts. The page tells itself of a mouse wheel, because in Safari's engine Playwright gives a
    // phone none.
    let way = 1;
    const walk = async () => {
      way = -way;
      await page.locator('canvas').dispatchEvent('wheel', { deltaY: 15 * way });
      return levels();
    };
    await expect.poll(walk, { intervals: [250] }).toEqual(['medium', 'low']);

    await settings(page).tap();
    await expect(level(page, 'Automatic')).toBeChecked();
    await expect(menu(page)).toContainText('Now on Low.');
    await menu(page).getByText('Medium', { exact: true }).tap();
    await expect(menu(page)).toContainText('Now on Medium.');
    await expect.poll(levels).toEqual(['medium', 'low', 'medium']);

    // The browser keeps the choice for the next visit.
    await page.reload();
    await arrival(page);
    await settings(page).tap();
    await expect(level(page, 'Medium')).toBeChecked();
    expect((await levels())[0]).toBe('medium');
    expect((await showroom(page))?.problems).toEqual([]);
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 640, height: 360 } });

  test('the hall starts on High', async ({ page }) => {
    const levels = await recordLevels(page);

    await page.goto('/hall');
    await arrival(page);

    expect((await levels())[0]).toBe('high');
  });

  test('a picture that the graphics card has dropped comes back as it was, on a lower level, until it is gone', async ({
    page,
  }) => {
    const words = page.getByRole('alert');
    const whole = modelsAt(1, 'lite', one);
    const [{ slug }] = one;
    const atTheCar = { at: 'car', slug };
    await page.goto(`/cars/${slug}?quality=medium`);
    await standsAt(page, atTheCar);

    await dropThePicture(page);
    await expect(words).toHaveText('The graphics card has dropped the picture. It should be back in a moment.');
    // The browser paints the empty canvas white, and the words could not be read on it.
    await expect(page.locator('canvas')).toBeHidden();
    await bringItBack(page);
    await standsAt(page, atTheCar);
    await expect(words).toHaveCount(0);
    expect((await showroom(page))?.quality).toBe('low');
    await hallAtRest(page, whole);
    await atRest(page);
    const before = await page.screenshot();

    // Low is the last level, so it comes back there once more.
    await dropThePicture(page);
    await expect(words).toHaveCount(1);
    await bringItBack(page);
    await standsAt(page, atTheCar);
    await expect(words).toHaveCount(0);
    await atRest(page);
    expect((await page.screenshot()).equals(before)).toBe(true);

    await dropThePicture(page);
    await expect(words).toContainText('There is no 3D picture right now. This is a photo of the standard car.');
    await expect(photo(page)).toBeVisible();
    await expect(page.locator('canvas')).toBeHidden();
  });

  test('after a graphics card that has given up the page starts on Low, and after two with a photo', async ({ page }) => {
    // Whatever the visitor has chosen.
    await page.addInitScript(() => localStorage.setItem('longhall.quality', 'medium'));
    const levels = await recordLevels(page);
    const words = page.getByRole('alert');
    const again = words.getByRole('button', { name: 'Try the 3D picture again' });
    const [{ slug }] = one;
    const atTheCar = { at: 'car', slug };
    await page.clock.install();
    await page.goto(`/cars/${slug}`);
    await standsAt(page, atTheCar);
    expect(await levels()).toEqual(['medium']);

    await dropItForGood(page);
    await again.click();
    await standsAt(page, atTheCar);
    await expect(words).toHaveCount(0);
    expect(await levels()).toEqual(['low']);

    await dropItForGood(page);
    await expect(again).toBeVisible();
    const models: string[] = [];
    page.on('request', (request) => request.url().includes('/models/') && models.push(request.url()));
    await page.reload();
    await expect(photo(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(models).toEqual([]);
    expect(await showroom(page)).toBeUndefined();

    // Whoever asks for it gets one more start on Low.
    await again.click();
    await standsAt(page, atTheCar);
    await expect(words).toHaveCount(0);
    expect(await levels()).toEqual(['low']);
  });

  test('a control for the 3D picture that goes with it leaves the focus to the heading', async ({ page }) => {
    const [{ slug, views }] = one;
    const heading = page.getByRole('heading', { level: 1 });
    await page.clock.install();
    await page.goto(`/cars/${slug}/configure?quality=low`);
    await standsAt(page, { at: 'configure', slug });
    const side = viewButton(page, views[2]);
    await side.press('Enter');
    await expect(side).toBeFocused();

    await dropItForGood(page);
    await expect(side).toHaveCount(0);
    await expect(heading).toBeFocused();

    await page.goto('/hall?quality=low');
    await standsAt(page, { at: 'hall' });
    await settings(page).click();
    await expect(menu(page).getByRole('heading', { name: 'Settings' })).toBeFocused();

    await dropItForGood(page);
    await expect(menu(page)).toHaveCount(0);
    await expect(heading).toBeFocused();
  });

  // The start on Low is the first test of the hall.
  for (const quality of ['high', 'medium']) {
    test(`the hall starts on the level "${quality}" with the finest model of a car`, async ({ page }) => {
      await page.goto(`/hall?quality=${quality}`);

      const state = await arrival(page);

      expect(state.quality).toBe(quality);
      await expect.poll(async () => (await showroom(page))?.models).toEqual(modelsAt(1, 'hero', one));
      expect((await showroom(page))?.problems).toEqual([]);
    });
  }
});
