import { expect, Locator, Page } from '@playwright/test';
import {
  arrival,
  atRest,
  cars,
  dial,
  errorsOf,
  recordFrames,
  showroom,
  standard,
  standardOfTheBmw,
  standsAt,
  stopTheClock,
  test,
  withOnly,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const porsche = '/cars/porsche-911-turbo-1975';
const bmw = '/cars/bmw-m3-1986';

/**
 * Waits until the camera keeps the car out of every one of these panels: each lies right of the part of the picture
 * that the camera keeps for the car, or below it.
 */
async function keepsTheCarClearOf(page: Page, panels: Locator[]): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const boxes = await Promise.all(panels.map((panel) => panel.boundingBox()));
  await expect
    .poll(async () => {
      const covered = (await showroom(page))?.covered;
      return boxes.map(
        (box) =>
          !!box &&
          !!covered &&
          (box.x >= width - covered.right - 1 || box.y >= height - covered.bottom - 1),
      );
    })
    .toEqual(panels.map(() => true));
}

/** The two panels of the configurator. */
const configurator = (page: Page, car: string) => [
  page.getByRole('region', { name: 'Views and neighbouring cars' }),
  page.getByRole('region', { name: `Configure the ${car}` }),
];

test('a visitor goes from the street through the hall to a car and its views, and Back returns place by place', async ({
  page,
}) => {
  const errors = errorsOf(page);
  // The street, the hall and the page of a car ask the API nothing. The configurator asks once for the car's prices
  // of today, however many views the visitor looks at.
  const calls: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      calls.push(pathname);
    }
  });
  await page.goto('/?quality=low');
  await standsAt(page, { at: 'entrance' });

  await page.getByRole('link', { name: 'Open the hall' }).click();
  await expect(page).toHaveURL('/hall');
  // Skips the opening, unless that is over by now. opening.spec.ts looks at it.
  await page.keyboard.press('Escape');
  await standsAt(page, { at: 'hall', position: 0 });

  await dial(page).getByRole('link', { name: 'Porsche 911 Turbo' }).click();
  await expect(page).toHaveURL(porsche);
  await expect(page).toHaveTitle('Porsche 911 Turbo · Longhall');
  await expect(page.getByRole('heading', { name: 'Porsche 911 Turbo' })).toBeVisible();
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975', view: { code: 'three-quarter' } });

  await page.getByRole('link', { name: 'Configure' }).click();
  // The address names the view and the options, so that it can be shared.
  await expect(page).toHaveURL(`${porsche}/configure?v=three-quarter&o=${standard}`);
  for (const [name, code] of [
    ['Front', 'front'],
    ['Side', 'side'],
    ['Rear', 'rear'],
    ['Top', 'top'],
    ['Three-quarter', 'three-quarter'],
  ]) {
    await page.getByRole('group', { name: 'Views' }).getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(`${porsche}/configure?v=${code}&o=${standard}`);
  }
  await standsAt(page, { at: 'configure', view: { code: 'three-quarter' } });

  // The views changed the address without new steps in the history, so one Back returns to the car.
  await page.goBack();
  await expect(page).toHaveURL(porsche);
  await standsAt(page, { at: 'car', view: { code: 'three-quarter' } });
  await page.goBack();
  await expect(page).toHaveURL('/hall');
  await standsAt(page, { at: 'hall', position: 0 });
  await page.goBack();
  await expect(page).toHaveURL('/?quality=low');
  await standsAt(page, { at: 'entrance' });
  expect(calls).toEqual(['/api/v1/cars/porsche-911-turbo-1975']);
  expect(errors).toEqual([]);
});

test('Next, Previous and Next, clicked quickly, end at the next car in one move', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${porsche}?quality=low`);
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975' });
  await atRest(page);
  const steps = () => page.evaluate(() => history.length);
  const before = await steps();
  // A picture can take longer than a move on a machine without a graphics card, and the camera would stand at each car
  // before the next click. So the page's time stands still but for 100 ms after each click, however long that takes.
  const pass = await stopTheClock(page);
  const frames = await recordFrames(page);

  for (const [rel, address] of [
    ['next', bmw],
    ['prev', porsche],
    ['next', bmw],
  ]) {
    await page.locator(`app-car-page a[rel=${rel}]`).click();
    await pass(100);
    await expect(page).toHaveURL((url) => url.pathname === address);
  }
  await page.clock.resume();

  await standsAt(page, { at: 'car', slug: 'bmw-m3-1986', view: { code: 'three-quarter' } });
  await expect(page).toHaveURL(bmw);
  // Each click was a step in the history, and all three were one move, which stood still only at its end.
  expect(await steps()).toBe(before + 3);
  const arrived = (await frames()).map((frame) => frame.arrived);
  expect(arrived.slice(arrived.indexOf(false), arrived.lastIndexOf(false))).not.toContain(true);
  expect(arrived.at(-1)).toBe(true);
});

test('the keys choose the views and the neighbouring car, and Escape goes back up to the hall', async ({
  page,
}) => {
  await page.goto(`${porsche}/configure?v=side&quality=low`);
  await standsAt(page, { at: 'configure', slug: 'porsche-911-turbo-1975', view: { code: 'side' } });

  await page.keyboard.press('2');
  await expect(page).toHaveURL(`${porsche}/configure?quality=low&v=front&o=${standard}`);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(`${bmw}/configure?v=front&o=${standardOfTheBmw}`);
  await standsAt(page, { at: 'configure', slug: 'bmw-m3-1986', view: { code: 'front' } });

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(bmw);
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(porsche);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/hall');
  await standsAt(page, { at: 'hall', position: 0 });
});

test('in the hall every light wall glows, and at a car only its own', async ({ page }) => {
  await page.goto('/hall?quality=low');
  await arrival(page);
  const glow = async () =>
    (await showroom(page))?.walls.map(({ bay, open }) => [bay, Math.round(open * 100) / 100]);
  await expect.poll(glow).toEqual([
    ['Bay_01', 1],
    ['Bay_02', 1],
    ['Bay_03', 1],
    ['Bay_04', 1],
    ['Bay_05', 1],
  ]);

  await dial(page).getByRole('link', { name: 'BMW M3' }).click();
  await standsAt(page, { at: 'car', slug: 'bmw-m3-1986' });

  await expect.poll(glow).toEqual([
    ['Bay_01', 0],
    ['Bay_02', 1],
    ['Bay_03', 0],
    ['Bay_04', 0],
    ['Bay_05', 0],
  ]);
});

test('at a car the camera closes down and its light wall steps back, and in the hall both are as before', async ({
  page,
}) => {
  const light = async () => {
    const { exposure, walls = [] } = (await showroom(page)) ?? {};
    return { exposure, behind: walls.map(({ behind }) => behind) };
  };
  await page.goto('/hall?quality=low');
  await arrival(page);
  await expect.poll(light).toEqual({ exposure: 2, behind: [0, 0, 0, 0, 0] });

  await dial(page).getByRole('link', { name: 'BMW M3' }).click();
  await standsAt(page, { at: 'car', slug: 'bmw-m3-1986' });
  await expect.poll(light).toEqual({ exposure: 1, behind: [0, 1, 0, 0, 0] });

  await page.keyboard.press('Escape');
  await standsAt(page, { at: 'hall', position: 0 });
  await expect.poll(light).toEqual({ exposure: 2, behind: [0, 0, 0, 0, 0] });
});

test('a drag turns a car on its own page too', async ({ page }) => {
  await page.goto(`${porsche}?quality=low`);
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975' });
  const eye = async () => (await showroom(page))?.eye ?? [];
  const before = await eye();
  // Left of the card with the figures.
  await page.mouse.move(80, 150);
  await page.mouse.down();
  await page.mouse.move(200, 150, { steps: 4 });
  await page.mouse.up();

  await expect.poll(eye).not.toEqual(before);
  await expect(page).toHaveURL(`${porsche}?quality=low`);
});

test.describe('on an upright phone', () => {
  // As much of an iPhone 14 as Brave leaves the page, upright.
  test.use({ viewport: { width: 390, height: 664 } });

  test('the configurator keeps clear of the car, which every view shows whole above it', async ({ page }) => {
    await page.goto(`${porsche}/configure?v=front&quality=low`);
    await arrival(page);

    // The camera fits the car into what the panels leave free, which is never less than 40% of the height.
    await keepsTheCarClearOf(page, configurator(page, 'Porsche 911 Turbo'));
    // Below the car, the views, the first choices and the total stay on the screen.
    await expect(page.getByRole('button', { name: 'Top', exact: true })).toBeInViewport({ ratio: 1 });
    const swatch = page.locator('label', { has: page.getByRole('radio', { name: 'Signal red' }) });
    await expect(swatch).toBeInViewport({ ratio: 1 });
    await expect(page.locator('app-configurator .total')).toBeInViewport({ ratio: 1 });
  });

  test('the name on the light wall shrinks into the part of the wall that a view shows, and stays whole', async ({
    page,
  }) => {
    await page.goto(`${porsche}/configure?v=three-quarter&quality=low`);
    await arrival(page);
    const name = async () => {
      const wall = (await showroom(page))?.walls.find(({ bay }) => bay === 'Bay_01');
      return wall && { ...wall.name, seen: wall.nameSeen, open: wall.open };
    };

    // From three quarters the phone sees too little of the wall for the name as it was drawn.
    await expect.poll(name).toMatchObject({ seen: 1, open: 1 });
    expect((await name())?.scale).toBeLessThan(1);

    // From the front it sees the far end of the wall, and the name moves there: more than a metre along the wall,
    // at about half its size. Under the configurator's panel the picture keeps the top 60% of the phone for the car.
    const view = (label: string) =>
      page.getByRole('group', { name: 'Views' }).getByRole('button', { name: label, exact: true }).click();
    await view('Front');
    await standsAt(page, { at: 'configure', view: { code: 'front' } });
    await expect.poll(name).toMatchObject({ seen: 1 });
    const front = await name();
    expect(Math.abs(front?.offsetM ?? 0)).toBeGreaterThan(1);
    expect(front?.scale).toBeLessThan(0.6);

    // From the side it sees all of it.
    await view('Side');
    await standsAt(page, { at: 'configure', view: { code: 'side' } });
    await expect.poll(name).toMatchObject({ scale: 1, offsetM: 0, seen: 1 });
  });
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the configurator keeps clear of the car, beside the panel and above the bar', async ({ page }) => {
    await page.goto(`${porsche}/configure?v=front&quality=low`);
    await arrival(page);

    await keepsTheCarClearOf(page, configurator(page, 'Porsche 911 Turbo'));
    await expect(page.getByRole('button', { name: 'Top', exact: true })).toBeInViewport({ ratio: 1 });
    // The panel shows a whole row of choices, not only the name of the first group.
    const swatch = page.locator('label', { has: page.getByRole('radio', { name: 'Signal red' }) });
    await expect(swatch).toBeInViewport({ ratio: 1 });
    await expect(page.locator('app-configurator .total')).toBeInViewport({ ratio: 1 });
  });
});

test('with less motion asked for, the camera cuts to the car behind a short fade, and flies nowhere', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/hall?quality=low');
  await arrival(page);
  const frames = await recordFrames(page);

  await dial(page).getByRole('link', { name: 'Porsche 911 Turbo' }).click();
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975' });

  // The camera stood in the doorway, and then at the car: never anywhere between them.
  const eyes = new Set((await frames()).map(({ eye }) => JSON.stringify(eye)));
  expect(eyes.size).toBe(2);
});

test('an unknown address leads back to the hall', async ({ page }) => {
  await page.goto('/garage');
  await expect(page.getByRole('heading')).toHaveText('There is nothing at this address.');

  await page.goto('/cars/unknown/configure');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom.');

  await page.getByRole('link', { name: 'Back to the hall' }).click();
  await expect(page).toHaveURL('/hall');
});

test('a car that has left the showroom says so, also behind an old share link', async ({ page }) => {
  await withOnly(page, cars.slice(0, 4));

  await page.goto('/cars/lancia-delta-integrale-1993/configure?v=side&o=paint-signal-red');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom.');

  await page.goto('/cars/lancia-delta-integrale-1993');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom.');
});

test('the Credits page names author, source, licence and changes of every model, without the API', async ({
  page,
}) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      calls.push(request.url());
    }
  });
  await page.goto('/');
  // The footer, which is on every page, credits what every page shows, and not the model of a car.
  await expect(page.getByRole('contentinfo')).not.toContainText('Lionsharp Studios');

  await page.getByRole('contentinfo').getByRole('link', { name: 'Credits' }).click();

  await expect(page).toHaveURL('/credits');
  await expect(page).toHaveTitle('Credits · Longhall');
  // The model of a car names its car.
  const porsche = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'FREE 1975 Porsche 911 (930) Turbo' }) });
  await expect(porsche).toContainText('Porsche 911 Turbo');
  await expect(porsche).toContainText('Lionsharp Studios');
  await expect(porsche.getByRole('link', { name: 'sketchfab.com' })).toHaveAttribute(
    'href',
    'https://sketchfab.com/3d-models/8568d9d14a994b9cae59499f0dbed21e',
  );
  await expect(porsche.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  );
  await expect(porsche.getByRole('definition').last()).not.toBeEmpty();
  // Every car has its credit, with what was changed on its model.
  for (const [title, car, author, change] of [
    ['[FREE] BMW M3 E30', 'BMW M3', 'Martin Trafas', 'roundel on the wheel caps covered'],
    ['Mazda RX-7', 'Mazda RX-7', 'wallon', 'cabin lining added'],
    ['Audi R8', 'Audi R8', 'wallon', 'body kit and bonnet vents removed'],
    ['FREE Lancia Delta HF Integrale evo 2', 'Lancia Delta HF Integrale', 'TARANTULA', 'roll cage'],
  ]) {
    const credit = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await expect(credit).toContainText(car);
    await expect(credit).toContainText(author);
    await expect(credit.getByRole('link', { name: 'CC BY 4.0' })).toBeVisible();
    await expect(credit.getByRole('definition').last()).toContainText(change);
  }
  // The stand-in left the site with its files in milestone 6, one release after the Porsche's own model came.
  await expect(page.getByRole('heading', { name: 'Car Concept' })).toHaveCount(0);
  expect(calls).toEqual([]);
});
