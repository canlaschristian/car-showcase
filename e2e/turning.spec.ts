import { expect, Page } from '@playwright/test';
import { cars, viewOf } from './catalogue';
import { atRest, misplaced, showroom, standsAt, test, viewButton, withOnly } from './showroom';

/** The buttons that turn a car and bring it closer, for whoever cannot drag it, scroll or spread two fingers. */

// A small picture on the Low level is quick without a graphics card.
test.use({ viewport: { width: 640, height: 360 } });

const [first, second] = cars;
const threeQuarter = viewOf(first, 'three-quarter');

const turnButton = (page: Page) => page.getByRole('button', { name: 'Turn and zoom', exact: true });
const pad = (page: Page) => page.getByRole('group', { name: 'Turn and zoom the car' });
const step = (page: Page, name: string) => pad(page).getByRole('button', { name, exact: true });
/** What a screen reader hears after a press. */
const seenFrom = (page: Page) => page.locator('app-car-views [role=status]');
const hint = (page: Page) => page.locator('app-car-views .hint');

const eye = async (page: Page) => (await showroom(page))?.eye ?? [];
/** How far the camera has gone around the car between two places, in degrees, in a view with this distance. */
const around = (from: number[], to: number[], { distanceM, elevationDeg } = threeQuarter) => {
  const radius = distanceM * Math.cos((elevationDeg * Math.PI) / 180);
  return (2 * Math.asin(Math.hypot(to[0] - from[0], to[2] - from[2]) / 2 / radius) * 180) / Math.PI;
};
/** Waits until the camera has come to rest there, to a hundredth of a metre. */
const comesTo = async (page: Page, there: number[]) => {
  await atRest(page);
  for (const [k, along] of (await eye(page)).entries()) expect(along).toBeCloseTo(there[k], 2);
};

/** Opens the first car, of two that are in the hall. */
async function open(page: Page, address = `/cars/${first.slug}`): Promise<number[]> {
  await withOnly(page, [first, second]);
  await page.goto(`${address}?quality=low`);
  await standsAt(page, { slug: first.slug });
  await atRest(page);
  return eye(page);
}

test('the keyboard alone turns the car, brings it closer, finds the ends and comes back', async ({ page }) => {
  const start = await open(page);
  const { lens } = (await showroom(page))!;

  await turnButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(turnButton(page)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(step(page, 'Turn left')).toBeFocused();

  // Enter and the arrow keys take the same step.
  await page.keyboard.press('Enter');
  await atRest(page);
  const left = await eye(page);
  expect(around(start, left)).toBeCloseTo(15, 1);
  await page.keyboard.press('ArrowRight');
  await comesTo(page, start);
  await page.keyboard.press('ArrowLeft');
  await comesTo(page, left);
  // From three quarters one step leads to the front or towards the side: the cars stand on both sides of the hall.
  await expect(seenFrom(page)).toHaveText(/^From the front( corner)?\.$/);
  await expect(page).toHaveURL(`/cars/${first.slug}?quality=low`);

  // Six steps up lead to the highest place, and from the view of the car it goes no lower.
  await expect(step(page, 'Look from lower')).toHaveAttribute('aria-disabled', 'true');
  for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowUp');
  await expect(step(page, 'Look from higher')).toHaveAttribute('aria-disabled', 'true');
  await expect(step(page, 'Look from lower')).not.toHaveAttribute('aria-disabled');
  await expect(seenFrom(page)).toHaveText(/^From the front( corner)?, from high above\.$/);
  await atRest(page);
  const high = await eye(page);
  await page.keyboard.press('ArrowUp');
  await comesTo(page, high);

  await expect(step(page, 'Go back')).toHaveAttribute('aria-disabled', 'true');
  for (let k = 0; k < 5; k++) await page.keyboard.press('+');
  await expect(step(page, 'Come closer')).toHaveAttribute('aria-disabled', 'true');
  await expect.poll(async () => (await showroom(page))?.lens).toBeLessThan(lens * 0.7);
  await expect(seenFrom(page)).toHaveText(/^From the front( corner)?, from high above, close\.$/);

  // Escape only closes the buttons. After that every key leads where it led before.
  await page.keyboard.press('Escape');
  await expect(pad(page)).toBeHidden();
  await expect(turnButton(page)).toBeFocused();
  await expect(page).toHaveURL(`/cars/${first.slug}?quality=low`);
  await page.keyboard.press('ArrowRight');
  await standsAt(page, { slug: second.slug });
});

test('with the buttons open, the arrow keys and Escape lead on and up from everywhere else', async ({ page }) => {
  await open(page);
  await turnButton(page).click();

  await viewButton(page, viewOf(first, 'side')).focus();
  await page.keyboard.press('ArrowRight');
  await standsAt(page, { slug: second.slug });
  await expect(pad(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/hall');
});

test('a button that is held turns the car on, and its end is no step of its own', async ({ page }) => {
  const start = await open(page);
  await turnButton(page).click();

  await step(page, 'Turn right').hover();
  await page.mouse.down();
  // Further than one step goes.
  await expect.poll(async () => around(start, await eye(page))).toBeGreaterThan(25);
  await page.mouse.up();

  await atRest(page);
  const there = await eye(page);
  await page.waitForTimeout(500);
  expect(await eye(page)).toEqual(there);
});

test('the buttons and the hint move neither the car nor the views when they come and go', async ({ page }) => {
  const start = await open(page);
  const places = async () => ({
    views: await page.getByRole('group', { name: 'Views' }).boundingBox(),
    button: await turnButton(page).boundingBox(),
    covered: (await showroom(page))?.covered,
  });
  await expect(hint(page)).toBeVisible();
  const before = await places();

  await turnButton(page).click();
  await expect(pad(page)).toBeVisible();
  await expect(hint(page)).toBeHidden();
  expect(await places()).toEqual(before);
  expect(await misplaced(page, { bar: 'app-top-bar', pad: 'app-turn-pad', views: '[aria-label=Views]' })).toEqual([]);

  await turnButton(page).click();
  await expect(pad(page)).toBeHidden();
  expect(await places()).toEqual(before);
  await comesTo(page, start);
});

test('a hint says how to turn the car until the visitor has done it, and never again', async ({ page }) => {
  const start = await open(page);
  await expect(hint(page)).toHaveText(/Drag the car to turn it/);

  // Left of the panel, and above the hint, which lets the mouse through as well.
  await page.mouse.move(80, 150);
  await page.mouse.down();
  await page.mouse.move(200, 150, { steps: 4 });
  await page.mouse.up();
  await expect(hint(page)).toHaveCount(0);
  await expect.poll(() => eye(page)).not.toEqual(start);

  await page.getByRole('link', { name: 'Next car' }).click();
  await standsAt(page, { slug: second.slug });
  await expect(hint(page)).toHaveCount(0);
});

test.describe('on an upright phone', () => {
  // As much of an iPhone 14 as Brave leaves the page, upright.
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('a tap is one step, and the hint speaks of a finger', async ({ page }) => {
    const start = await open(page, `/cars/${first.slug}/configure`);
    await expect(hint(page).locator('.with-finger')).toBeVisible();
    await expect(hint(page).locator('.with-mouse')).toBeHidden();

    await turnButton(page).tap();
    await step(page, 'Turn right').tap();
    await atRest(page);

    expect(around(start, await eye(page))).toBeCloseTo(15, 1);
  });
});
