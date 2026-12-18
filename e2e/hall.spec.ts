import { expect, test } from '@playwright/test';
import { arrival, errorsOf, showroom } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

test.describe('the hall', () => {
  test('is drawn with the stand-in car, and the engine reports that it arrived there', async ({
    page,
  }) => {
    const errors = errorsOf(page);

    await page.goto('/hall?quality=low');
    const state = await arrival(page);

    expect(state.place).toEqual({ at: 'hall', position: 0 });
    expect(state.quality).toBe('low');
    expect(state.frames).toBeGreaterThan(0);
    // Low brings the lighter car. The floor mirrors the far one.
    expect(state.models).toEqual([
      'hall/v1/hall.glb',
      'stand-in/v1/far.glb',
      'stand-in/v1/lite.glb',
    ]);
    // Without ?floor the floor is the polished one of milestone 3, which mirrors the lamps on Low.
    expect(state.floor).toEqual({ kind: 'polished', mirrors: ['lamps'] });
    expect(state.problems).toEqual([]);
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page).toHaveTitle('The hall · Longhall');
    expect(errors).toEqual([]);
  });

  // The floors to try in milestone 4. Task 7 keeps the one that is picked, and these tests with it.
  test('mirrors only the cars on the floor "cars", and nothing of the room', async ({ page }) => {
    const errors = errorsOf(page);

    await page.goto('/hall?quality=low&floor=cars');
    const state = await arrival(page);

    expect(state.floor).toEqual({ kind: 'cars', mirrors: ['cars'] });
    expect(state.problems).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('mirrors nothing on the floor "matte"', async ({ page }) => {
    const errors = errorsOf(page);

    await page.goto('/hall?quality=low&floor=matte');
    const state = await arrival(page);

    expect(state.floor).toEqual({ kind: 'matte', mirrors: [] });
    expect(state.problems).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('draws nothing while it stands still, which saves the battery of a phone', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    await page.waitForTimeout(500);
    const before = (await showroom(page))?.frames;

    await page.waitForTimeout(1500);

    expect((await showroom(page))?.frames).toBe(before);
  });

  test('takes the visitor to the first car with an arrow key, and stands still there', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);

    await page.keyboard.press('ArrowUp');

    await expect
      .poll(async () => (await showroom(page))?.place, { timeout: 15_000 })
      .toEqual({ at: 'hall', position: 1 });
    expect((await showroom(page))?.hallPosition).toBe(1);
  });

  test('gives the arrow keys back to the page when the visitor leaves the hall', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    await page.getByRole('link', { name: 'All cars' }).click();
    await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
    // A listener added now hears the key after the engine, and sees whether the engine kept it from the page.
    await page.evaluate(() =>
      window.addEventListener('keydown', (event) => {
        document.body.dataset['keptFromPage'] = String(event.defaultPrevented);
      }),
    );

    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(1_000);

    expect(await page.evaluate(() => document.body.dataset['keptFromPage'])).toBe('false');
    // The hall behind the list stays where the visitor left it.
    expect((await showroom(page))?.hallPosition).toBe(0);
  });

  test('follows the mouse wheel over the picture, through the text that lies on top of it', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);

    // The middle of the picture, where the page's title and text lie over the canvas.
    await page.mouse.move(320, 180);
    await page.mouse.wheel(0, 300);

    // Three quarters of the way to the first car: the camera glides on to it.
    await expect
      .poll(async () => (await showroom(page))?.place, { timeout: 15_000 })
      .toEqual({ at: 'hall', position: 1 });
  });

  test('is not fetched for the list of cars, which needs no 3D', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    expect(await showroom(page)).toBeUndefined();
  });

  test('says when the 3D engine did not come, and fetches it again on a click', async ({
    page,
  }) => {
    await page.goto('/');
    await page.route('**/*.js', (route) => route.abort());

    await page.getByRole('link', { name: 'Look into the hall' }).click();
    await expect(page.getByRole('alert')).toContainText('The hall did not load.');

    await page.unroute('**/*.js');
    await page.getByRole('button', { name: 'Try again' }).click();

    expect((await arrival(page)).place).toEqual({ at: 'hall', position: 0 });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
