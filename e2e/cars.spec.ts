import { expect, Locator, Page } from '@playwright/test';
import { Car, cars, codesOf, credits, optionsOf, standardOf, viewOf } from './catalogue';
import {
  arrival,
  atRest,
  dial,
  errorsOf,
  option,
  recordFrames,
  showroom,
  standsAt,
  stopTheClock,
  tab,
  test,
  viewButton,
  withOnly,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const [first, second] = cars;
const addressOf = ({ slug }: Car) => `/cars/${slug}`;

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

/** What lies on the picture of a car: its panel and its views. */
const overThePicture = (page: Page) => [page.locator('.panel'), page.getByRole('group', { name: 'Views' })];

test('a visitor goes from the street through the hall to a car and its views, and Back returns place by place', async ({
  page,
}) => {
  const errors = errorsOf(page);
  // The street, the hall and the page of a car ask the API nothing. Its options ask once for the prices of today,
  // however many views the visitor looks at.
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

  const [standard, ...others] = first.views;
  await dial(page).getByRole('link', { name: first.name }).click();
  await expect(page).toHaveURL(addressOf(first));
  await expect(page).toHaveTitle(`${first.name} · Longhall`);
  await expect(page.getByRole('heading', { name: first.name })).toBeVisible();
  await standsAt(page, { at: 'car', slug: first.slug, view: { code: standard.code } });

  await page.getByRole('link', { name: 'All options' }).click();
  // The address names the view and the options, so that it can be shared.
  const showing = (code: string) => `${addressOf(first)}/configure?v=${code}&o=${codesOf(first)}`;
  await expect(page).toHaveURL(showing(standard.code));
  for (const view of [...others, standard]) {
    await viewButton(page, view).click();
    await expect(page).toHaveURL(showing(view.code));
  }
  await standsAt(page, { at: 'configure', view: { code: standard.code } });

  // The views changed the address without new steps in the history, so one Back returns to the car.
  await page.goBack();
  await expect(page).toHaveURL(addressOf(first));
  await standsAt(page, { at: 'car', view: { code: standard.code } });
  await page.goBack();
  await expect(page).toHaveURL('/hall');
  // The hall begins at the car that the visitor comes from.
  await standsAt(page, { at: 'hall', position: 1 });
  await page.goBack();
  await expect(page).toHaveURL('/?quality=low');
  await standsAt(page, { at: 'entrance' });
  expect(calls).toEqual([`/api/v1/cars/${first.slug}`]);
  expect(errors).toEqual([]);
});

test('Next, Previous and Next, clicked quickly, end at the next car in one move', async ({ page }) => {
  await page.clock.install();
  await page.goto(`${addressOf(first)}?quality=low`);
  await standsAt(page, { at: 'car', slug: first.slug });
  await atRest(page);
  const steps = () => page.evaluate(() => history.length);
  const before = await steps();
  // A picture can take longer than a move on a machine without a graphics card, and the camera would stand at each car
  // before the next click. So the page's time stands still but for 100 ms after each click, however long that takes.
  const pass = await stopTheClock(page);
  const frames = await recordFrames(page);

  for (const [rel, car] of [
    ['next', second],
    ['prev', first],
    ['next', second],
  ] as const) {
    await page.locator(`app-top-bar a[rel=${rel}]`).click();
    await pass(100);
    await expect(page).toHaveURL((url) => url.pathname === addressOf(car));
  }
  await page.clock.resume();

  await standsAt(page, { at: 'car', slug: second.slug, view: { code: second.views[0].code } });
  await expect(page).toHaveURL(addressOf(second));
  // Each click was a step in the history, and all three were one move, which stood still only at its end.
  expect(await steps()).toBe(before + 3);
  const arrived = (await frames()).map((frame) => frame.arrived);
  expect(arrived.slice(arrived.indexOf(false), arrived.lastIndexOf(false))).not.toContain(true);
  expect(arrived.at(-1)).toBe(true);
});

test('the arrows lead to the neighbouring car in the same view, and Escape goes back up to the hall', async ({
  page,
}) => {
  await page.goto(`${addressOf(first)}/configure?v=side&quality=low`);
  await standsAt(page, { at: 'configure', slug: first.slug, view: { code: 'side' } });

  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(`${addressOf(second)}/configure?v=side&o=${codesOf(second)}`);
  await standsAt(page, { at: 'configure', slug: second.slug, view: { code: 'side' } });

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(addressOf(second));
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(addressOf(first));
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/hall');
  await standsAt(page, { at: 'hall', position: 1 });
});

test('in the hall every light wall glows, and at a car only its own', async ({ page }) => {
  await page.goto('/hall?quality=low');
  await arrival(page);
  const glow = async () =>
    (await showroom(page))?.walls.map(({ bay, open }) => [bay, Math.round(open * 100) / 100]);
  await expect.poll(glow).toEqual(cars.map(({ bay }) => [bay, 1]));

  await dial(page).getByRole('link', { name: second.name }).click();
  await standsAt(page, { at: 'car', slug: second.slug });

  await expect.poll(glow).toEqual(cars.map(({ bay }) => [bay, bay === second.bay ? 1 : 0]));
});

test('at a car the camera closes down and its light wall steps back, and in the hall both are as before', async ({
  page,
}) => {
  const light = async () => {
    const { exposure, walls = [] } = (await showroom(page)) ?? {};
    return { exposure, behind: walls.map(({ behind }) => behind) };
  };
  const asInTheHall = { exposure: 2, behind: cars.map(() => 0) };
  await page.goto('/hall?quality=low');
  await arrival(page);
  await expect.poll(light).toEqual(asInTheHall);

  await dial(page).getByRole('link', { name: second.name }).click();
  await standsAt(page, { at: 'car', slug: second.slug });
  await expect.poll(light).toEqual({ exposure: 1, behind: cars.map((car) => (car === second ? 1 : 0)) });

  await page.keyboard.press('Escape');
  await standsAt(page, { at: 'hall', position: 2 });
  await expect.poll(light).toEqual(asInTheHall);
});

test('a drag turns a car on its own page too', async ({ page }) => {
  await page.goto(`${addressOf(first)}?quality=low`);
  await standsAt(page, { at: 'car', slug: first.slug });
  const eye = async () => (await showroom(page))?.eye ?? [];
  const before = await eye();
  // Left of the panel, and above the views.
  await page.mouse.move(80, 150);
  await page.mouse.down();
  await page.mouse.move(200, 150, { steps: 4 });
  await page.mouse.up();

  await expect.poll(eye).not.toEqual(before);
  await expect(page).toHaveURL(`${addressOf(first)}?quality=low`);
});

test.describe('on an upright phone', () => {
  // As much of an iPhone 14 as Brave leaves the page, upright.
  test.use({ viewport: { width: 390, height: 664 } });

  test('the wheels show from close by while their tab is open, and then the car as the visitor had turned it', async ({
    page,
  }) => {
    await page.goto(`${addressOf(first)}/configure?v=side&quality=low`);
    await standsAt(page, { at: 'configure', view: { code: 'side' } });
    const eye = async () => (await showroom(page))?.eye ?? [];
    const before = await eye();
    await page.mouse.move(80, 200);
    await page.mouse.down();
    await page.mouse.move(200, 220, { steps: 4 });
    await page.mouse.up();
    await expect.poll(eye).not.toEqual(before);
    await atRest(page);
    const turned = await eye();

    await tab(page, 'Wheels').click();
    await standsAt(page, { at: 'configure', view: { code: 'detail' } });
    // The page went there and not the visitor, so a link still shows the car as they left it.
    await expect(page).toHaveURL((url) => url.searchParams.get('v') === 'side');

    // Every view shows the paint, and so does the visitor's own.
    await tab(page, 'Paint').click();
    await standsAt(page, { at: 'configure', view: { code: 'side' } });
    await atRest(page);
    for (const [k, along] of (await eye()).entries()) expect(along).toBeCloseTo(turned[k], 2);
  });

  test('the name on the light wall shrinks into the part of the wall that a view shows, and stays whole', async ({
    page,
  }) => {
    await page.goto(`${addressOf(first)}/configure?v=three-quarter&quality=low`);
    await arrival(page);
    const name = async () => {
      const wall = (await showroom(page))?.walls.find(({ bay }) => bay === first.bay);
      return wall && { ...wall.name, seen: wall.nameSeen, open: wall.open };
    };

    // From three quarters the phone sees too little of the wall for the name as it was drawn.
    await expect.poll(name).toMatchObject({ seen: 1, open: 1 });
    expect((await name())?.scale).toBeLessThan(1);

    // From the front it sees the far end of the wall, and the name moves there: more than a metre along the wall,
    // at about half its size.
    await viewButton(page, viewOf(first, 'front')).click();
    await standsAt(page, { at: 'configure', view: { code: 'front' } });
    await expect.poll(name).toMatchObject({ seen: 1 });
    const front = await name();
    expect(Math.abs(front?.offsetM ?? 0)).toBeGreaterThan(1);
    expect(front?.scale).toBeLessThan(0.6);

    // From the side it sees all of it.
    await viewButton(page, viewOf(first, 'side')).click();
    await standsAt(page, { at: 'configure', view: { code: 'side' } });
    await expect.poll(name).toMatchObject({ scale: 1, offsetM: 0, seen: 1 });
  });
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the camera keeps the car beside the panel and above the views', async ({ page }) => {
    await page.goto(`${addressOf(first)}/configure?v=front&quality=low`);
    await arrival(page);

    await keepsTheCarClearOf(page, overThePicture(page));
    await expect(viewButton(page, first.views.at(-1)!)).toBeInViewport({ ratio: 1 });
    // The panel shows a whole row of options without scrolling.
    await expect(option(page, optionsOf(first, 'paint')[0])).toBeInViewport({ ratio: 1 });
  });
});

test('with less motion asked for, the camera cuts to the car behind a short fade, and flies nowhere', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/hall?quality=low');
  await arrival(page);
  const frames = await recordFrames(page);

  await dial(page).getByRole('link', { name: first.name }).click();
  await standsAt(page, { at: 'car', slug: first.slug });

  // The camera stood in the doorway, and then at the car: never anywhere between them.
  const eyes = new Set((await frames()).map(({ eye }) => JSON.stringify(eye)));
  expect(eyes.size).toBe(2);
});

test('an unknown address leads back to the hall', async ({ page }) => {
  await page.goto('/garage');
  await expect(page.getByRole('heading')).toHaveText('There is nothing at this address');

  await page.goto('/cars/unknown/configure');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom');

  await page.getByRole('link', { name: 'Go to the hall' }).click();
  await expect(page).toHaveURL('/hall');
});

test('a car that has left the showroom says so, also behind an old share link', async ({ page }) => {
  const gone = cars.at(-1)!;
  await withOnly(page, cars.slice(0, -1));

  await page.goto(`${addressOf(gone)}/configure?v=side&o=${standardOf(gone, 'paint').code}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom');

  await page.goto(addressOf(gone));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This car is not in the showroom');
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
  const models = credits.filter(({ carSlug }) => carSlug);
  for (const { author } of models) await expect(page.getByRole('contentinfo')).not.toContainText(author);

  await page.getByRole('contentinfo').getByRole('link', { name: 'Credits' }).click();

  await expect(page).toHaveURL('/credits');
  await expect(page).toHaveTitle('Credits · Longhall');
  // Every car has its credit, with its picture, and with what was changed on its model.
  expect(models.map(({ carSlug }) => carSlug).sort()).toEqual(cars.map(({ slug }) => slug).sort());
  for (const { title, carSlug, author, sourceUrl, licence, licenceUrl, changesMade } of models) {
    const { name, card } = cars.find(({ slug }) => slug === carSlug)!;
    const credit = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: `${name}, ${card.year}`, exact: true }) });
    await expect(credit.locator('img')).toHaveJSProperty('naturalWidth', 1600);
    // The page writes a licence without hyphens.
    const terms = licence.replaceAll('-', ' ');
    await expect(credit).toContainText(`${title} by ${author}, ${terms}`);
    await expect(credit.getByRole('link', { name: title, exact: true })).toHaveAttribute('href', sourceUrl);
    await expect(credit.getByRole('link', { name: terms })).toHaveAttribute('href', licenceUrl);
    await expect(credit).toContainText(`What was changed ${changesMade}`);
  }
  // The stand-in left the site with its files in milestone 6, one release after the Porsche's own model came.
  await expect(page.getByRole('heading', { name: 'Car Concept' })).toHaveCount(0);
  expect(calls).toEqual([]);
});
