import { expect, Page } from '@playwright/test';
import { cars, modelsAt } from './catalogue';
import { arrival, atRest, hallAtRest, showroom, ShowroomState, standsAt, test, withOnly } from './showroom';

/** One car is enough for a level, and much quicker without a graphics card. */
const porsche = cars.slice(0, 1);
test.beforeEach(({ page }) => withOnly(page, porsche));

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
    await hallAtRest(page, modelsAt(1, 'lite', porsche));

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
    const whole = modelsAt(1, 'lite', porsche);
    const atPorsche = { at: 'car', slug: 'porsche-911-turbo-1975' };
    await page.goto('/cars/porsche-911-turbo-1975?quality=medium');
    await standsAt(page, atPorsche);

    await dropThePicture(page);
    await expect(words).toHaveText('The graphics card has dropped the picture. It should be back in a moment.');
    // The browser paints the empty canvas white, and the words could not be read on it.
    await expect(page.locator('canvas')).toBeHidden();
    await bringItBack(page);
    await standsAt(page, atPorsche);
    await expect(words).toHaveCount(0);
    expect((await showroom(page))?.quality).toBe('low');
    await hallAtRest(page, whole);
    await atRest(page);
    const before = await page.screenshot();

    // Low is the last level, so it comes back there once more.
    await dropThePicture(page);
    await expect(words).toHaveCount(1);
    await bringItBack(page);
    await standsAt(page, atPorsche);
    await expect(words).toHaveCount(0);
    await atRest(page);
    expect((await page.screenshot()).equals(before)).toBe(true);

    await dropThePicture(page);
    await expect(words).toContainText('this browser cannot bring it back');
    await words.getByRole('button', { name: 'Reload the page' }).click();
    await standsAt(page, atPorsche);
    expect((await showroom(page))?.problems).toEqual([]);
  });

  // The start on Low is the first test of the hall.
  for (const quality of ['high', 'medium']) {
    test(`the hall starts on the level "${quality}" with the finest model of a car`, async ({ page }) => {
      await page.goto(`/hall?quality=${quality}`);

      const state = await arrival(page);

      expect(state.quality).toBe(quality);
      await expect.poll(async () => (await showroom(page))?.models).toEqual(modelsAt(1, 'hero', porsche));
      expect((await showroom(page))?.problems).toEqual([]);
    });
  }
});
