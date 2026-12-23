import { expect, Page } from '@playwright/test';
import { arrival, cars, modelsAt, showroom, ShowroomState, test, withOnly } from './showroom';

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
    await expect.poll(async () => (await showroom(page))?.models).toEqual(modelsAt(1, 'lite', porsche));

    // A step to and fro in the hall, over and over. Without a graphics card every picture of it takes too long.
    let way = 1;
    const walk = async () => {
      way = -way;
      await page.mouse.wheel(0, 30 * way);
      return levels();
    };
    await page.mouse.move(160, 120);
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
