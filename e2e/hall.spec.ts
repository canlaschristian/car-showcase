import { expect } from '@playwright/test';
import { cars, coloursOf, modelsAt, onLow, standardOf, totalOf } from './catalogue';
import {
  arrival,
  atRest,
  blursCheaply,
  dial,
  errorsOf,
  hallAtRest,
  misplaced,
  recordFrames,
  showroom,
  standsAt,
  test,
  total,
  withOnly,
  wordsTouchInTheHall,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const [first] = cars;

test.describe('the hall', () => {
  test('is drawn with all its cars, and the engine reports that it arrived there', async ({
    page,
  }) => {
    const errors = errorsOf(page);

    await page.goto('/hall?quality=low');
    const state = await arrival(page);

    expect(state.place).toEqual({ at: 'hall', position: 0 });
    expect(state.quality).toBe('low');
    expect(state.frames).toBeGreaterThan(0);
    // The light model of each car comes first, and after it the detailed ones of the two next to the doors, on Low
    // the lighter ones. A picture of light that did not come would be a problem.
    await expect
      .poll(async () => (await showroom(page))?.models)
      .toEqual(onLow);
    expect((await showroom(page))?.problems).toEqual([]);
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page).toHaveTitle('The hall · Longhall');
    expect(errors).toEqual([]);
  });

  test('draws nothing while it stands still, which saves the battery of a phone', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    await hallAtRest(page, onLow);
    await page.waitForTimeout(500);
    const before = (await showroom(page))?.frames;

    await page.waitForTimeout(1500);

    expect((await showroom(page))?.frames).toBe(before);
  });

  test('lights the wall behind the car in the colour of its paint, with its name', async ({ page }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);

    const [wall] = (await hallAtRest(page, onLow)).walls;

    // The paint that the car comes in gives its wall this colour. The name is in the wide Mona Sans.
    expect(wall).toMatchObject({
      bay: first.bay,
      text: first.card.wallText,
      open: 1,
      color: coloursOf(standardOf(first, 'paint')).wall,
      typeface: 'Mona Sans Wide',
    });
    expect(wall.nameShare).toBeGreaterThan(0.3);
    expect(wall.nameShare).toBeLessThanOrEqual(0.8);
  });

  // On the graphics card the browser would make a program for each new kind of shape first, and no frame comes then.
  test('lets the processor draw the names on the walls and the sign over the doors', async ({ page }) => {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      const asked: unknown[] = Object.assign(window, { asked: [] }).asked;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
        if (kind === '2d') asked.push(options ?? 'nothing');
        return getContext.call(this, kind, options);
      } as typeof getContext;
    });
    await page.goto('/hall?quality=low');
    await arrival(page);
    await hallAtRest(page, onLow);

    const asked = await page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);

    expect(asked).toEqual(Array(cars.length + 1).fill({ willReadFrequently: true }));
  });

  test('takes the visitor to the first car with an arrow key, and stands still there', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    // An open panel keeps the arrows that scroll it while the focus is in it, or the next one would lead to the second
    // car.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');

    await page.keyboard.press('ArrowUp');

    await expect
      .poll(async () => (await showroom(page))?.place)
      .toEqual({ at: 'hall', position: 1 });
    expect((await showroom(page))?.hallPosition).toBe(1);
  });

  test('with less motion asked for, goes to the first car behind a short fade, and glides nowhere', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/hall?quality=low');
    await arrival(page);
    const eye = async () => (await showroom(page))?.eye;
    const place = async () => (await showroom(page))?.place;
    const atTheDoors = await eye();
    const frames = await recordFrames(page);

    // The engine names the new place as soon as the picture fades down, and the camera goes there in the dark.
    await page.keyboard.press('ArrowUp');
    await expect.poll(place).toEqual({ at: 'hall', position: 1 });
    await expect.poll(eye).not.toEqual(atTheDoors);
    const atTheFirstCar = await eye();
    await page.mouse.move(320, 180);
    await page.mouse.wheel(0, 100);
    await expect.poll(place).toEqual({ at: 'hall', position: 2 });
    await expect.poll(eye).not.toEqual(atTheFirstCar);

    // The camera stood at the doors, at the first car and at the second: never anywhere between them.
    const eyes = new Set((await frames()).map(({ eye }) => JSON.stringify(eye)));
    expect(eyes.size).toBe(3);
  });

  test('gives the arrow keys back to the page when the visitor leaves the hall', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Credits' }).click();
    await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();
    // The engine knows that its canvas is hidden once the browser has drawn the new page, as the visitor does. Without
    // a graphics card a picture takes up to 0.6 s there, and the key would come before it.
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    // A listener added now hears the key after the engine, and sees whether the engine kept it from the page.
    await page.evaluate(() =>
      window.addEventListener('keydown', (event) => {
        document.body.dataset['keptFromPage'] = String(event.defaultPrevented);
      }),
    );

    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(1_000);

    expect(await page.evaluate(() => document.body.dataset['keptFromPage'])).toBe('false');
    // The hall behind the page stays where the visitor left it.
    expect((await showroom(page))?.hallPosition).toBe(0);
  });

  test('goes one car on with every notch of the mouse wheel, through the text that lies on top of the picture', async ({
    page,
  }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    const place = async () => (await showroom(page))?.place;

    // The middle of the picture, where the page's title and text lie over the canvas.
    await page.mouse.move(320, 180);
    for (const position of [1, 2, 3]) {
      await page.mouse.wheel(0, 100);
      await expect.poll(place).toEqual({ at: 'hall', position });
    }

    await page.mouse.wheel(0, -100);
    await expect.poll(place).toEqual({ at: 'hall', position: 2 });
  });

  test('teaches in the doorway how to walk, and after the first step how to open a car', async ({ page }) => {
    const place = async () => (await showroom(page))?.place;
    const [walk, view] = ['Scroll to walk', 'Click a car to view it'].map((words) => page.getByText(words));
    await page.goto('/hall?quality=low');
    await arrival(page);
    await expect(walk).toBeInViewport({ ratio: 1 });
    await expect(view).toHaveCount(0);

    // A hand that rests on a touchpad moves the camera a little, and it goes back: that is no step.
    const eye = async () => (await showroom(page))?.eye;
    const atTheDoors = await eye();
    const frames = await recordFrames(page);
    await page.mouse.move(320, 180);
    await page.mouse.wheel(0, 8);
    await expect.poll(async () => new Set((await frames()).map(({ eye }) => String(eye))).size).toBeGreaterThan(1);
    await expect.poll(eye).toEqual(atTheDoors);
    await expect(walk).toBeInViewport({ ratio: 1 });

    await page.keyboard.press('ArrowRight');
    await expect(walk).toHaveCount(0);
    await expect(view).toBeInViewport({ ratio: 1 });
    await expect.poll(place).toEqual({ at: 'hall', position: 1 });
    // Whoever has walked knows how. Back in the doorway, the first hint does not come again.
    await page.keyboard.press('ArrowLeft');
    await expect.poll(place).toEqual({ at: 'hall', position: 0 });
    await expect(walk).toHaveCount(0);
    await expect(view).toBeInViewport({ ratio: 1 });
  });

  // A style of the first picture once moved the hint into the corner, only for whoever wants less motion.
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`a hint and what stands around it touch nothing on every screen (motion: ${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto('/hall?quality=low');
      await arrival(page);
      await expect(page.locator('app-hint p')).toHaveCount(1);
      const wrong: string[] = [];

      for (const position of [0, 1]) {
        if (position === 1) {
          await page.keyboard.press('ArrowRight');
          await standsAt(page, { at: 'hall', position });
          await expect(page.getByText('Click a car to view it')).toBeVisible();
          // For a moment the last hint fades out behind this one.
          await expect(page.locator('app-hint p')).toHaveCount(1);
        }
        // The first two are a phone at a zoom of 200%.
        for (const [width, height] of [
          ...[[180, 320], [195, 332], [320, 568], [390, 664], [768, 954]],
          ...[[568, 320], [750, 331], [640, 520], [1366, 650]],
        ]) {
          await page.setViewportSize({ width, height });
          await atRest(page);
          const around = {
            'the hint': 'app-hint p',
            'the name of the showroom': '.wordmark',
            'the way to the cars': '[popovertarget=cars]',
            'the way to the settings': '.tools [popovertarget=settings]',
            'the legal text': 'body footer p',
          };
          // A low window scrolls to the last line. On a narrow dial the name of the car ahead stands above the line.
          const low = height <= 512;
          const found = [
            ...(await misplaced(page, { ...around, 'the dial': 'app-dial' }, low)),
            ...(position === 0 ? [] : await misplaced(page, { ...around, 'the name': 'app-dial [aria-current] .model' }, low)),
          ];
          wrong.push(...found.map((words) => `${words} at ${width} × ${height}, at stop ${position}`));
        }
      }
      expect(wrong).toEqual([]);
    });
  }

  test('says beside the mouse which car a click opens, and opens it', async ({ page }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    await page.keyboard.press('ArrowUp');
    await expect
      .poll(async () => (await showroom(page))?.place)
      .toEqual({ at: 'hall', position: 1 });

    // 12 m before the first car and turned towards it, the camera sees the car in the middle of the picture. Its name
    // on the dial, a link of its own, lies lower.
    const words = `The hall, before the ${first.name}, car 1 of ${cars.length}.`;
    const canvas = page.getByRole('img', { name: words });
    const label = page.locator('app-pointer-label');
    await page.mouse.move(320, 70);
    await expect(canvas).toHaveCSS('cursor', 'grab');
    await expect(label).toHaveText('');
    await page.mouse.move(320, 190);
    await expect(canvas).toHaveCSS('cursor', 'pointer');
    await expect(label).toHaveText(`View ${first.name}`);
    const { x, y } = (await label.boundingBox())!;
    expect([x, y]).toEqual([336, 206]);
    // A drag opens nothing. This one ends where it began, so the visitor stays before this car.
    await page.mouse.down();
    await page.mouse.move(308, 190, { steps: 2 });
    await expect(label).toHaveText('');
    await page.mouse.move(320, 190, { steps: 2 });
    await page.mouse.up();
    await expect(label).toHaveText(`View ${first.name}`);
    await page.mouse.click(320, 190);

    await expect(page).toHaveURL(`/cars/${first.slug}`);
    await expect(label).toHaveText('');
  });

  // One row above the line of a narrow dial names the car ahead, or the one that has the keyboard.
  test('opens from a narrow dial the car whose name shows, and never the one whose name has made room', async ({
    page,
  }) => {
    const [ahead, other] = cars;
    await page.setViewportSize({ width: 480, height: 480 });
    await withOnly(page, [ahead, other]);
    await page.goto('/hall?quality=low');
    await arrival(page);
    await page.keyboard.press('ArrowUp');
    await standsAt(page, { at: 'hall', position: 1 });
    const [wayAhead, way] = [ahead, other].map(({ slug }) => dial(page).locator(`a[href="/cars/${slug}"]`));
    const name = way.locator('.words');
    await expect(wayAhead.locator('.words')).toHaveCSS('opacity', '1');

    await way.focus();

    await expect(wayAhead.locator('.words')).toHaveCSS('opacity', '0');
    await expect(name).toHaveCSS('opacity', '1');
    const { x, y, width, height } = (await name.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(page).toHaveURL(`/cars/${other.slug}`);
  });

  test('opens the page of a car also with a click on its light wall', async ({ page }) => {
    await page.goto('/hall?quality=low');
    await arrival(page);
    const canvas = page.getByRole('img', { name: 'The hall from its doorway' });

    // The wall of the first car, on the right, is the largest thing in the picture from the doorway.
    await page.mouse.move(320, 20);
    await expect(canvas).toHaveCSS('cursor', 'grab');
    await page.mouse.move(570, 100);
    await expect(canvas).toHaveCSS('cursor', 'pointer');
    await page.mouse.click(570, 100);

    await expect(page).toHaveURL(`/cars/${first.slug}`);
  });

  test('is not fetched for a page without the hall, which needs no 3D', async ({ page }) => {
    await page.goto('/credits');
    await page.waitForLoadState('networkidle');

    expect(await showroom(page)).toBeUndefined();
  });

  test('keeps the light car when the detailed one does not come, and fetches it again on a click', async ({
    page,
  }) => {
    // Only that of the first car: it keeps its light model, the car beside it gets its detailed one, and one file
    // fails.
    const [detailed, light] = [`${first.files}/hero.glb`, `${first.files}/far.glb`];
    await page.route(`**/models/${detailed}*`, (route) => route.abort());
    // On High, which a computer that draws on its processor would soon leave.
    await page.goto('/hall?quality=high');
    await arrival(page);

    await expect(page.getByRole('alert')).toContainText(`The ${first.name} did not load completely.`);
    await expect
      .poll(async () => (await showroom(page))?.models)
      .toEqual(modelsAt(1, 'hero').map((file) => (file === detailed ? light : file)));
    // And why, in the words of the browser.
    expect((await showroom(page))?.problems).toEqual([expect.stringContaining(`model-failed: ${detailed}: `)]);

    await page.unroute(`**/models/${detailed}*`);
    await page.getByRole('button', { name: 'Try again' }).click();

    await expect
      .poll(async () => (await showroom(page))?.models)
      .toEqual(modelsAt(1, 'hero'));
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('comes without a car whose files do not come, names it, and fetches it again on a click', async ({ page }) => {
    const [here, missing] = cars;
    await withOnly(page, [here, missing]);
    await page.route(`**/models/${missing.files}/**`, (route) => route.abort());
    // With newer prices the page would ask for the files by itself, before the click.
    await page.route('**/api/**', () => {});
    await page.goto('/hall?quality=low');
    await arrival(page);

    await expect(page.getByRole('alert')).toContainText(`The ${missing.name} did not load completely.`);
    const withoutIt = ['hall/v3/hall.glb', `${here.files}/lite.glb`].sort();
    await expect.poll(async () => (await showroom(page))?.models).toEqual(withoutIt);
    const size = page.viewportSize()!;
    expect(await wordsTouchInTheHall(page)).toEqual([]);
    await page.setViewportSize(size);

    // Its page is there all the same, with its options.
    await dial(page).getByRole('link', { name: missing.name }).click();
    await standsAt(page, { at: 'car', slug: missing.slug });
    await page.getByRole('link', { name: 'All options' }).click();
    await expect(total(page)).toContainText(totalOf(missing));

    await page.unroute(`**/models/${missing.files}/**`);
    await page.getByRole('button', { name: 'Try again' }).click();

    await expect.poll(async () => (await showroom(page))?.models).toEqual(modelsAt(2, 'lite', [here, missing]));
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('takes the notice back when the files of a car come with its newest prices', async ({ page }) => {
    await withOnly(page, [first]);
    const files = `**/models/${first.files}/**`;
    await page.route(files, (route) => route.abort());
    await page.goto(`/cars/${first.slug}?quality=low`);
    await expect(page.getByRole('alert')).toContainText(`The ${first.name} did not load completely.`);

    // The options ask the API for the prices of today.
    await page.unroute(files);
    await page.getByRole('link', { name: 'All options' }).click();

    await expect.poll(async () => (await showroom(page))?.models).toEqual(modelsAt(1, 'lite', [first]));
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('comes although the thread that unpacks its models answers nothing', async ({ page }) => {
    // As on a phone that has ended the thread because its memory was short. Nothing tells the page.
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        override postMessage() {}
      };
    });
    await withOnly(page, cars.slice(0, 1));

    await page.goto('/hall?quality=low');

    expect((await arrival(page)).problems).toEqual([]);
  });

  test('says when the 3D engine did not come, and fetches it again on a click', async ({
    page,
  }) => {
    const programs = /\.js(\?|$)/;
    await page.goto('/credits?quality=low');
    await page.route(programs, (route) => route.abort());

    await page.getByRole('link', { name: 'Longhall, to the hall' }).click();
    await expect(page.getByRole('alert')).toContainText('The hall did not load.');
    expect(await wordsTouchInTheHall(page)).toEqual([]);

    await page.unroute(programs);
    await page.getByRole('button', { name: 'Try again' }).click();

    expect((await arrival(page)).place).toEqual({ at: 'hall', position: 0 });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

// blurCheaply replaces a line of a shader of Three.js. If a new version has another line there, every test over the
// hall gets slow, or runs out of time, and none of them says why. So this one does.
test('the pictures of light get the cheap blur of these tests', async ({ page }) => {
  await withOnly(page, [first]);
  await page.goto('/hall?quality=low');
  await arrival(page);

  expect(await blursCheaply(page), 'blurCheaply (showroom.ts) finds its line in no shader of Three.js').toBe(true);
});
