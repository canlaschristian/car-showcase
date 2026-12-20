import { expect, Page, test } from '@playwright/test';
import { arrival, atRest, errorsOf, recordFrames, showroom, withSecondCar } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const porsche = '/cars/porsche-911-turbo-1975';
const bmw = '/cars/bmw-m3-1986';

/** Waits until the camera stands at a place like this one. */
async function standsAt(page: Page, place: object): Promise<void> {
  await expect
    .poll(
      async () => {
        const state = await showroom(page);
        return { place: state?.place, arrived: state?.arrived };
      },
      { timeout: 30_000 },
    )
    .toMatchObject({ place, arrived: true });
}

const dial = (page: Page) => page.getByRole('navigation', { name: 'Cars in the hall' });

test('a visitor goes from the hall to a car and through its views, and Back returns place by place', async ({
  page,
}) => {
  const errors = errorsOf(page);
  // Until milestone 7 brings the prices, nothing on these pages wakes the database.
  const calls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      calls.push(request.url());
    }
  });
  await page.goto('/?quality=low');
  await expect(page).toHaveURL('/hall?quality=low');
  await arrival(page);

  await dial(page).getByRole('link', { name: 'Porsche 911 Turbo' }).click();
  await expect(page).toHaveURL(porsche);
  await expect(page).toHaveTitle('Porsche 911 Turbo · Longhall');
  await expect(page.getByRole('heading', { name: 'Porsche 911 Turbo' })).toBeVisible();
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975', view: { code: 'three-quarter' } });

  await page.getByRole('link', { name: 'Configure' }).click();
  await expect(page).toHaveURL(`${porsche}/configure`);
  for (const [name, code] of [
    ['Front', 'front'],
    ['Side', 'side'],
    ['Rear', 'rear'],
    ['Top', 'top'],
    ['Three-quarter', 'three-quarter'],
  ]) {
    await page.getByRole('group', { name: 'Views' }).getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(`${porsche}/configure?v=${code}`);
  }
  await standsAt(page, { at: 'configure', view: { code: 'three-quarter' } });

  // The views changed the address without new steps in the history, so one Back returns to the car.
  await page.goBack();
  await expect(page).toHaveURL(porsche);
  await standsAt(page, { at: 'car', view: { code: 'three-quarter' } });
  await page.goBack();
  await expect(page).toHaveURL('/hall?quality=low');
  await standsAt(page, { at: 'hall', position: 0 });
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
});

test('Next, Previous and Next, clicked quickly, end at the next car in one move', async ({ page }) => {
  await withSecondCar(page);
  await page.goto(`${porsche}?quality=low`);
  await standsAt(page, { at: 'car', slug: 'porsche-911-turbo-1975' });
  await atRest(page);
  const steps = () => page.evaluate(() => history.length);
  const before = await steps();
  const frames = await recordFrames(page);

  // Playwright clicks a link only once it has stood still for two frames, which takes longer than a move on a
  // machine without a graphics card. A quick visitor clicks as soon as the link is there, so the page does.
  await page.evaluate(async () => {
    const click = async (rel: string) => {
      for (let tries = 0; tries < 500; tries++) {
        const link = document.querySelector<HTMLAnchorElement>(`app-car-page a[rel=${rel}]`);
        if (link) {
          link.click();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error(`No link ${rel}`);
    };
    await click('next');
    await click('prev');
    await click('next');
  });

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
  await withSecondCar(page);
  await page.goto(`${porsche}/configure?v=side&quality=low`);
  await standsAt(page, { at: 'configure', slug: 'porsche-911-turbo-1975', view: { code: 'side' } });

  await page.keyboard.press('2');
  await expect(page).toHaveURL(`${porsche}/configure?v=front&quality=low`);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(`${bmw}/configure?v=front`);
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
  await withSecondCar(page);
  await page.goto('/hall?quality=low');
  await arrival(page);
  const glow = async () =>
    (await showroom(page))?.walls.map(({ bay, open }) => [bay, Math.round(open * 100) / 100]);
  await expect.poll(glow, { timeout: 30_000 }).toEqual([
    ['Bay_01', 1],
    ['Bay_02', 1],
  ]);

  await dial(page).getByRole('link', { name: 'BMW M3' }).click();
  await standsAt(page, { at: 'car', slug: 'bmw-m3-1986' });

  await expect.poll(glow, { timeout: 10_000 }).toEqual([
    ['Bay_01', 0],
    ['Bay_02', 1],
  ]);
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

test('a car that is not in the showroom says so, also behind an old share link', async ({ page }) => {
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
  // No page shows the stand-in any more, so the footer, which is on every page, does not credit it.
  await expect(page.getByRole('contentinfo')).not.toContainText('Car Concept');

  await page.getByRole('contentinfo').getByRole('link', { name: 'Credits' }).click();

  await expect(page).toHaveURL('/credits');
  await expect(page).toHaveTitle('Credits · Longhall');
  // The stand-in, which no car shows any more, but whose files are still online. It names the car it stood in for.
  const standIn = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Car Concept' }) });
  await expect(standIn).toContainText('Porsche 911 Turbo');
  await expect(standIn).toContainText('Eric Chadwick, Darmstadt Graphics Group GmbH');
  await expect(standIn.getByRole('link', { name: 'github.com' })).toHaveAttribute(
    'href',
    'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
  );
  await expect(standIn.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  );
  await expect(standIn.getByRole('definition').last()).not.toBeEmpty();
  // The model of a car names its car.
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Lionsharp Studios' }),
  ).toContainText('Porsche 911 Turbo');
  expect(calls).toEqual([]);
});
