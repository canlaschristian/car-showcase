import { expect, Page } from '@playwright/test';
import { cars, codesOf, modelsAt } from './catalogue';
import { arrival, errorsOf, hallAtRest, showroom, standsAt, test, withOnly } from './showroom';

// CI machines draw without a graphics card. A small picture keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

/** With ?perf the hall draws frame after frame, slowly without a graphics card. So it gets only the cars it needs. */
const two = cars.slice(0, 2);
const [first, second] = two;
test.beforeEach(({ page }) => withOnly(page, two));
/** The model files in the picture with these two, on Low. */
const twoOnLow = modelsAt(1, 'lite', two);

/** The model files in the picture on each level, with only the first car in the hall. */
const models = { high: modelsAt(1, 'hero', [first]), low: modelsAt(1, 'lite', [first]) };

/** With ?perf the engine draws frame after frame. A few more, and everything new is on the graphics card. */
async function fewMoreFrames(page: Page): Promise<void> {
  const before = (await showroom(page))?.frames ?? 0;
  await expect
    .poll(async () => (await showroom(page))?.frames ?? 0)
    .toBeGreaterThanOrEqual(before + 5);
}

/**
 * Clicks a level in the panel, and waits until the engine is on it, with the car of that level. The click goes
 * straight to the button. Playwright's own click first checks over several frames that the button stands still and
 * is not covered, and needs 12 to 14 frames in all. The other tests click the panel as a visitor does.
 */
async function switchTo(page: Page, level: 'high' | 'low'): Promise<void> {
  await page
    .getByRole('group', { name: 'Level' })
    .getByRole('button', { name: level === 'high' ? 'High' : 'Low' })
    .dispatchEvent('click');
  await expect
    .poll(async () => {
      const state = await showroom(page);
      return [state?.quality, state?.models];
    })
    .toEqual([level, models[level]]);
}

test.describe('the ?perf panel', () => {
  test('switches to High and back twice, and the graphics card holds as much as before', async ({ page }) => {
    // Without a graphics card ?perf draws frame after frame, each in 0.15 to 0.2 s on a fast processor and in
    // several times as long on GitHub's. Each switch fetches another model and puts it on the graphics card in
    // between, one piece in a frame. So one car has to do here: with two, a switch took more than a minute on a slow
    // machine of GitHub's. That the neighbours' models are freed as well, the tour of all cars shows.
    test.slow();
    await withOnly(page, [first]);
    const errors = errorsOf(page);
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await expect
      .poll(async () => (await showroom(page))?.models)
      .toEqual(models.low);
    // The count starts after a first round, so that whatever the first visit to High leaves on the graphics
    // card for both levels is not counted as memory that was not given back. It is exact: one shape or picture that
    // stayed behind would show after one more round. Milestones 3 to 8 switched ten times.
    await switchTo(page, 'high');
    await switchTo(page, 'low');
    await fewMoreFrames(page);
    const before = (await showroom(page))?.memory;

    await switchTo(page, 'high');
    await switchTo(page, 'low');
    await fewMoreFrames(page);

    expect((await showroom(page))?.memory).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('fits the widest name of 16 characters to 80% of the width of its wall', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await hallAtRest(page, twoOnLow);

    await page
      .getByRole('group', { name: `Wall text of the ${first.name}` })
      .getByRole('button', { name: 'WWWWWWWWWWWWWWWW' })
      .click();

    await expect
      .poll(async () => (await showroom(page))?.walls.map(({ text }) => text))
      .toEqual(['WWWWWWWWWWWWWWWW', second.card.wallText]);
    const [wall] = (await showroom(page))?.walls ?? [];
    expect(wall.nameShare).toBeGreaterThan(0.75);
    expect(wall.nameShare).toBeLessThanOrEqual(0.8);
  });

  test('fades the light walls down and up again', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    await hallAtRest(page, twoOnLow);
    const walls = page.getByRole('group', { name: 'Light walls' });
    const brightness = async () => (await showroom(page))?.walls.map(({ open }) => open);

    await walls.getByRole('button', { name: 'Fade down' }).click();
    await expect.poll(brightness).toEqual([0, 0]);
    await walls.getByRole('button', { name: 'Fade up' }).click();
    await expect.poll(brightness).toEqual([1, 1]);
  });

  test('shows what the frames of the last second cost', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);
    const panel = page.getByRole('region', { name: 'Performance' });

    const value = (name: string) => panel.locator('dt', { hasText: name }).locator('+ dd');
    await expect(value('Frame')).toHaveText(/^\d+\.\d ms, slowest \d+\.\d ms$/);
    await expect(value('Draw calls')).toHaveText(/^[1-9][\d,]*$/);
    await expect(value('Triangles')).toHaveText(/^[1-9][\d,]*$/);
  });

  test('opens a view of the car in the configurator, and goes back to the hall', async ({ page }) => {
    await page.goto('/hall?perf&quality=low');
    await arrival(page);

    const { code, label } = first.views[1];
    await page
      .getByRole('group', { name: first.name, exact: true })
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(page).toHaveURL(`/cars/${first.slug}/configure?v=${code}&o=${codesOf(first)}`);
    await expect
      .poll(async () => {
        const state = await showroom(page);
        return { place: state?.place, arrived: state?.arrived };
      })
      .toMatchObject({
        place: { at: 'configure', slug: first.slug, view: { code } },
        arrived: true,
      });

    await page.getByRole('button', { name: 'Hall', exact: true }).click();

    // The hall opens where the visitor has left it: at the car.
    await expect(page).toHaveURL('/hall');
    await expect
      .poll(async () => (await showroom(page))?.place)
      .toEqual({ at: 'hall', position: 1 });
  });

  test('goes out to the street', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto('/hall?perf&quality=low');
    await arrival(page);

    await page
      .getByRole('group', { name: 'Places' })
      .getByRole('button', { name: 'Outside' })
      .click();

    await standsAt(page, { at: 'entrance' });
    await expect(page).toHaveURL('/');
    // The hall's file has the point outside, the gate and the place of the sign, so the engine misses nothing.
    expect((await showroom(page))?.problems).toEqual([]);
    expect(errors).toEqual([]);
  });
});
