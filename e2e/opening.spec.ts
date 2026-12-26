import { expect, Page } from '@playwright/test';
import { cars, onLow } from './catalogue';
import {
  dial,
  errorsOf,
  recordFrames,
  showroom,
  ShowroomState,
  spoken,
  standsAt,
  standsInDetail,
  stopTheClock,
  test,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const openTheHall = (page: Page) => page.getByRole('link', { name: 'Open the hall' });
const skip = (page: Page) => page.getByRole('button', { name: 'Skip the opening' });
/** The name of the showroom at the top of the hall, which leads back to the street. */
const wayOut = (page: Page) => page.getByRole('link', { name: 'Longhall, back to the street' });
const state = async (page: Page) => (await showroom(page)) as ShowroomState;
/** How brightly each light wall glows. */
const allDark = cars.map(() => 0);
const allLit = cars.map(() => 1);

/** Opens the street with a clock that the test can stop, once everything has loaded. */
async function onTheStreet(page: Page): Promise<(ms: number) => Promise<void>> {
  await page.clock.install();
  await page.goto('/?quality=low');
  await standsInDetail(page, { at: 'entrance' }, onLow);
  return stopTheClock(page);
}

test('the gate folds back, the camera glides in, the dial appears, and the walls light up in turn', async ({
  page,
}) => {
  const errors = errorsOf(page);
  const pass = await onTheStreet(page);
  const outside = await state(page);
  expect(outside).toMatchObject({ rig: 'entrance', gate: 0 });
  // The camera stands 30 m before the gate, and the light walls are dark.
  expect(outside.eye?.[2]).toBe(30);
  expect(outside.walls.map(({ open }) => open)).toEqual(allDark);

  await openTheHall(page).click();
  await pass(1_000);

  // The way to skip it is there at once, and nothing else of the page of the hall.
  await expect(skip(page)).toBeVisible();
  await expect(dial(page)).toBeHidden();
  await expect(wayOut(page)).toBeHidden();
  const opens = await state(page);
  expect(opens.gate).toBeGreaterThan(0.2);
  expect(opens.gate).toBeLessThan(1);

  await pass(1_400);
  const comes = await state(page);
  expect(comes).toMatchObject({ rig: 'opening', gate: 1, arrived: false });
  expect(comes.eye?.[2]).toBeGreaterThan(3);
  expect(comes.eye?.[2]).toBeLessThan(25);

  await pass(3_700);
  const stands = await state(page);
  expect(stands).toMatchObject({ rig: 'hall', arrived: true, eye: [0, 1.9, 0], place: { at: 'hall', position: 0 } });
  await expect(dial(page)).toBeVisible();
  await expect(skip(page)).toHaveCount(0);

  // The walls: the one nearest the doors first.
  await pass(700);
  const glow = (await state(page)).walls.map(({ open }) => open);
  expect(glow[0]).toBeGreaterThan(0.2);
  expect(glow).toEqual([...glow].sort((a, b) => b - a));
  expect(glow.at(-1)).toBe(0);
  await pass(2_200);
  expect((await state(page)).walls.map(({ open }) => open)).toEqual(allLit);
  expect((await state(page)).problems).toEqual([]);
  expect(errors).toEqual([]);
});

test('with the keyboard alone the way in is told, and goes on from the doorway to the first car', async ({ page }) => {
  const pass = await onTheStreet(page);
  const theHall = page.getByRole('heading', { level: 1, name: 'The hall' });

  await openTheHall(page).focus();
  await page.keyboard.press('Enter');
  await pass(1_000);
  await expect(theHall).toBeFocused();
  await expect(spoken(page)).toHaveText('The gate opens. Escape or "Skip the opening" goes straight in.');

  await page.keyboard.press('Tab');
  await expect(skip(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await pass(500);
  const [{ name }] = cars;
  await expect(spoken(page)).toHaveText(`You stand in the doorway. ${cars.length} cars, the first is the ${name}.`);
  await expect(skip(page)).toHaveCount(0);
  // Without this the next Tab went to the last line of the page, past all cars.
  await expect(theHall).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Walk in' })).toBeFocused();
  await page.keyboard.press('Enter');
  await pass(3_000);
  // The button has become the way to the car, and has kept the focus.
  const toTheCar = page.getByRole('link', { name: 'See the car' });
  await expect(toTheCar).toBeFocused();
  await expect(toTheCar).toHaveAccessibleName(`See the car: ${name}`);
});

test('Skip works at any moment, with a click and with Escape', async ({ page }) => {
  const pass = await onTheStreet(page);

  for (const [ms, how] of [
    [100, 'click'],
    [2_500, 'Escape'],
  ] as const) {
    await openTheHall(page).click();
    await pass(ms);
    expect((await state(page)).rig, `after ${ms} ms`).toBe('opening');

    await (how === 'click' ? skip(page).click() : page.keyboard.press(how));
    // A short fade, and the walls light up together.
    await pass(2_000);

    const stands = await state(page);
    expect(stands, `after ${ms} ms`).toMatchObject({ rig: 'hall', arrived: true, gate: 1, eye: [0, 1.9, 0] });
    expect(stands.walls.map(({ open }) => open)).toEqual(allLit);
    await expect(skip(page)).toHaveCount(0);
    await expect(dial(page)).toBeVisible();

    // Out again for the next time, behind a short fade.
    await wayOut(page).click();
    await pass(1_000);
    expect(await state(page), `after ${ms} ms`).toMatchObject({ rig: 'entrance', arrived: true, gate: 0 });
  }
});

test('the opening waits while the visitor looks at another browser tab, and goes on where it was', async ({ page }) => {
  const errors = errorsOf(page);
  const pass = await onTheStreet(page);
  await openTheHall(page).click();
  await pass(1_500);
  const { eye, gate } = await state(page);

  // What the browser tells a page whose tab the visitor leaves and comes back to a minute later. (With more than one
  // tab, the browser of these tests hides none.)
  const tab = (visibility: 'hidden' | 'visible') =>
    page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility });
      document.dispatchEvent(new Event('visibilitychange'));
    }, visibility);
  await tab('hidden');
  await page.clock.fastForward(60_000);
  await tab('visible');

  expect(await state(page)).toMatchObject({ rig: 'opening', eye, gate });
  await page.clock.resume();
  await standsAt(page, { at: 'hall', position: 0 });
  expect(await state(page)).toMatchObject({ rig: 'hall', gate: 1 });
  await expect.poll(async () => (await state(page)).walls.map(({ open }) => open)).toEqual(allLit);
  expect(errors).toEqual([]);
});

test('a visitor who opens the hall before the engine has come sees the opening once it is there', async ({ page }) => {
  const errors = errorsOf(page);
  // The one file that draws comes late, as on a slow line.
  let come = () => {};
  const late = new Promise<void>((resolve) => (come = resolve));
  await page.route(/\.js(\?|$)/, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes('WebGLRenderer')) await late;
    await route.fulfill({ response });
  });
  await page.goto('/?quality=low');

  await openTheHall(page).click();

  // The way to skip it is there already, before anything can move.
  await expect(skip(page)).toBeVisible();
  await expect(dial(page)).toBeHidden();
  expect(await showroom(page)).toBeFalsy();
  const frames = await recordFrames(page);
  come();
  await standsAt(page, { at: 'hall', position: 0 });

  // Once the hall is there, the camera comes in from the street, and the gate opens before it. Without an opening the
  // camera would stand in the doorway at once.
  const opening = (await frames()).filter(({ rig, eye }) => rig === 'opening' && eye);
  expect(opening[0]).toMatchObject({ arrived: false, eye: [0, expect.any(Number), 30] });
  expect(opening[0].gate).toBeLessThan(0.1);
  const way = opening.map(({ eye }) => eye![2]);
  expect(way).toEqual([...way].sort((one, other) => other - one));
  expect(opening.filter(({ gate, eye }) => gate === 1 && eye![2] > 3 && eye![2] < 25)).not.toEqual([]);
  expect(await state(page)).toMatchObject({ rig: 'hall', gate: 1, eye: [0, 1.9, 0] });
  await expect.poll(async () => (await state(page)).walls.map(({ open }) => open)).toEqual(allLit);
  await expect(skip(page)).toHaveCount(0);
  await expect(dial(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('whoever has been in the hall starts there the next time, and the name of the showroom leads out', async ({
  page,
}) => {
  await page.goto('/?quality=low');
  await standsAt(page, { at: 'entrance' });
  await openTheHall(page).click();
  await expect(page).toHaveURL('/hall');
  await page.keyboard.press('Escape');
  await standsAt(page, { at: 'hall', position: 0 });

  await page.goto('/?quality=low');

  await expect(page).toHaveURL('/hall?quality=low');
  await standsAt(page, { at: 'hall', position: 0 });
  expect((await state(page)).gate).toBe(1);

  await wayOut(page).click();
  await expect(page).toHaveURL('/');
  await standsAt(page, { at: 'entrance' });
});

test('a click on the gate leads in, and with less motion asked for behind a short fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?quality=low');
  await standsAt(page, { at: 'entrance' });
  const canvas = page.getByRole('img', { name: /^The street before the hall at night/ });
  const { eye } = await state(page);

  // Over the brick and the sky nothing can be clicked, and the camera stays where it is: no motion.
  await page.mouse.move(60, 20);
  await expect(canvas).not.toHaveCSS('cursor', 'pointer');
  // Its foot lies behind the shade of the words, which lets everything through.
  await page.mouse.move(320, 210);
  await expect(canvas).toHaveCSS('cursor', 'pointer');
  await page.mouse.move(320, 185);
  expect((await state(page)).eye).toEqual(eye);
  const frames = await recordFrames(page);
  await page.mouse.click(320, 185);

  await expect(page).toHaveURL('/hall');
  await standsAt(page, { at: 'hall', position: 0 });
  // The camera stood on the street, and then in the doorway: never anywhere between them.
  const eyes = new Set((await frames()).map(({ eye }) => JSON.stringify(eye)));
  expect(eyes.size).toBe(2);
});
