import { expect, Page, test } from '@playwright/test';
import { arrival, errorsOf, hallAtRest, showroom, standard } from './showroom';

// CI machines draw without a graphics card. A small picture keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

/** The model files in the picture on each level. */
const models = {
  high: ['bmw-m3-1986/v1/hero.glb', 'hall/v3/hall.glb', 'porsche-911-turbo-1975/v1/hero.glb'],
  low: ['bmw-m3-1986/v1/lite.glb', 'hall/v3/hall.glb', 'porsche-911-turbo-1975/v1/lite.glb'],
};

/** With ?perf the engine draws frame after frame. A few more, and everything new is on the graphics card. */
async function fewMoreFrames(page: Page): Promise<void> {
  const before = (await showroom(page))?.frames ?? 0;
  await expect
    .poll(async () => (await showroom(page))?.frames ?? 0, { timeout: 30_000 })
    .toBeGreaterThanOrEqual(before + 5);
}

/**
 * Clicks a level in the panel, and waits until the engine is on it, with the car of that level. The click goes
 * straight to the button. Playwright's own click first checks over several frames that the button stands still and
 * is not covered, and needs 12 to 14 frames in all: more than the switch itself, which needs 8 to 10. The other
 * tests click the panel as a visitor does. A minute leaves room for a machine of GitHub's that draws twice as
 * slowly as the others.
 */
async function switchTo(page: Page, level: 'high' | 'low'): Promise<void> {
  await page
    .getByRole('group', { name: 'Level' })
    .getByRole('button', { name: level === 'high' ? 'High' : 'Low' })
    .dispatchEvent('click');
  await expect
    .poll(
      async () => {
        const state = await showroom(page);
        return [state?.quality, state?.models];
      },
      { timeout: 60_000 },
    )
    .toEqual([level, models[level]]);
}

test.describe('the ?perf panel', () => {
  test('switches ten times between High and Low, and the graphics card holds as much as before', async ({
    page,
  }) => {
    // Without a graphics card ?perf draws frame after frame, each in 0.15 to 0.2 s on a fast processor and in
    // several times as long on GitHub's. Each switch fetches the other car and puts it on the graphics card in
    // between. With Playwright's click this test took 1.1 to 1.8 minutes on GitHub in milestone 4, and 2.1 to more
    // than 4 in milestone 5, whose frames cost more. Sent straight to the button, the click saves about half of each
    // switch. In milestone 7 the test took 3.2 and 3.7 minutes, and ran out of 6 on a machine that took 1.5 to 2.2
    // times as long for every test that draws. 10 minutes leave room for such a machine.
    test.setTimeout(600_000);
    const errors = errorsOf(page);
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await expect
      .poll(async () => (await showroom(page))?.models, { timeout: 30_000 })
      .toEqual(models.low);
    // The count starts after a first round, so that whatever the first visit to High leaves on the graphics
    // card for both levels is not counted as memory that was not given back.
    await switchTo(page, 'high');
    await switchTo(page, 'low');
    await fewMoreFrames(page);
    const before = (await showroom(page))?.memory;

    for (let round = 1; round <= 5; round++) {
      await switchTo(page, 'high');
      await switchTo(page, 'low');
    }
    await fewMoreFrames(page);

    expect((await showroom(page))?.memory).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('fits the widest name of 16 characters to 80% of the width of its wall', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await hallAtRest(page, models.low);

    await page
      .getByRole('group', { name: 'Wall text of the Porsche 911 Turbo' })
      .getByRole('button', { name: 'WWWWWWWWWWWWWWWW' })
      .click();

    await expect
      .poll(async () => (await showroom(page))?.walls.map(({ text }) => text), { timeout: 15_000 })
      .toEqual(['WWWWWWWWWWWWWWWW', 'M3']);
    const [wall] = (await showroom(page))?.walls ?? [];
    expect(wall.nameShare).toBeGreaterThan(0.75);
    expect(wall.nameShare).toBeLessThanOrEqual(0.8);
  });

  test('fades the light walls down and up again', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await hallAtRest(page, models.low);
    const walls = page.getByRole('group', { name: 'Light walls' });
    const brightness = async () => (await showroom(page))?.walls.map(({ open }) => open);

    await walls.getByRole('button', { name: 'Fade down' }).click();
    await expect.poll(brightness, { timeout: 15_000 }).toEqual([0, 0]);
    await walls.getByRole('button', { name: 'Fade up' }).click();
    await expect.poll(brightness, { timeout: 15_000 }).toEqual([1, 1]);
  });

  test('shows what the frames of the last second cost', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    const panel = page.getByRole('region', { name: 'Performance' });

    const value = (name: string) => panel.locator('dt', { hasText: name }).locator('+ dd');
    await expect(value('Frame')).toHaveText(/^\d+\.\d ms, slowest \d+\.\d ms$/, {
      timeout: 30_000,
    });
    await expect(value('Draw calls')).toHaveText(/^[1-9][\d,]*$/);
    await expect(value('Triangles')).toHaveText(/^[1-9][\d,]*$/);
  });

  test('opens a view of the car in the configurator, and goes back to the hall', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);

    await page
      .getByRole('group', { name: 'Porsche 911 Turbo' })
      .getByRole('button', { name: 'Front' })
      .click();
    await expect(page).toHaveURL(`/cars/porsche-911-turbo-1975/configure?v=front&o=${standard}`);
    await expect
      .poll(
        async () => {
          const state = await showroom(page);
          return { place: state?.place, arrived: state?.arrived };
        },
        { timeout: 15_000 },
      )
      .toMatchObject({
        place: { at: 'configure', slug: 'porsche-911-turbo-1975', view: { code: 'front' } },
        arrived: true,
      });

    await page.getByRole('button', { name: 'Hall', exact: true }).click();

    await expect(page).toHaveURL('/hall');
    await expect
      .poll(async () => (await showroom(page))?.place, { timeout: 15_000 })
      .toEqual({ at: 'hall', position: 0 });
  });

  test('cuts to the point outside, before the doors', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto('/hall?perf&quality=low');
    await arrival(page);

    await page
      .getByRole('group', { name: 'Places' })
      .getByRole('button', { name: 'Outside' })
      .click();

    await expect
      .poll(async () => {
        const state = await showroom(page);
        return [state?.place, state?.arrived];
      })
      .toEqual([{ at: 'entrance' }, true]);
    // The hall's file has the point outside, so the engine misses nothing.
    expect((await showroom(page))?.problems).toEqual([]);
    expect(errors).toEqual([]);
  });
});
