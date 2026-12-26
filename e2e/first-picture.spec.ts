import { expect, Page } from '@playwright/test';
import { anotherOf, Car, cars, extraOf } from './catalogue';
import { openCar, showroom, standsAt, test, withOnly } from './showroom';
import { apart, atRest, hold, Place, placeInPicture, placeOfStill, still, windows } from './still-pictures';

const [first] = cars;
const image = (page: Page) => still(page).locator('img');
const fileOf = ({ slug }: Car, { code }: { code: string }) => `/stills/v1/${slug}-${code}.webp`;

test.describe('the still picture of the hall and of a car', () => {
  // Two tests, which can run at the same time: without a graphics card each of them takes a minute or more.
  const places = { 'the hall and the first car': [null, first], 'the other cars': cars.slice(1) };
  for (const [names, asked] of Object.entries(places)) {
    test(`lies where the engine draws the same then, also where a car needs a wider lens: ${names}`, async ({ page }) => {
      // Then the way to the next car is a short fade.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // In the second one it is its width that decides how large each car is.
      const some = [windows[0], [900, 760]] as const;
      const stops = asked.map((car) => ({ car, sizes: !car || car === first ? windows : some }));
      const goTo = async (car: Car | null) => {
        const [width, height] = windows[0];
        await page.setViewportSize({ width, height });
        if (car) await openCar(page, car);
      };
      const letTheModelsCome = await hold(page, /\/models\//);
      await page.goto('/hall?quality=low');
      const pictures: Place[] = [];
      for (const { car, sizes } of stops) {
        await goTo(car);
        await expect(still(page, car ? 'car' : 'hall')).toBeVisible();
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          const { shape, ...place } = await atRest(page, () => placeOfStill(page));
          const what = `${car?.name ?? 'the hall'} in ${width} × ${height}`;
          for (const part of shape) expect(part, what).toBeCloseTo(1, 2);
          pictures.push(place);
        }
      }

      letTheModelsCome();
      await page.goto('/hall?quality=low');
      for (const { car, sizes } of stops) {
        await goTo(car);
        await standsAt(page, car ? { at: 'car', slug: car.slug } : { at: 'hall', position: 0 });
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          const place = pictures.shift()!;
          const what = `${car?.name ?? 'the hall'} in ${width} × ${height}`;
          // Less than a pixel, and less than 1%.
          await expect.poll(async () => apart(await placeInPicture(page), place), what).toBeLessThan(1);
        }
      }
    });
  }

  test('is there before the program, and does not move when the page is there', async ({ page }) => {
    await page.route('**/models/**', () => {}); // The 3D picture never comes.
    const paint = extraOf(first, 'paint');
    const ways: [address: string, size: readonly [number, number], file: string | RegExp][] = [
      ...windows.map((size): (typeof ways)[number] => [`/cars/${first.slug}`, size, /paint/]),
      [`/cars/${first.slug}/configure?o=${paint.code}`, windows[0], fileOf(first, paint)],
      ['/hall', windows[0], /hall/],
      ['/hall', windows[4], /hall/],
    ];
    for (const [to, [width, height], file] of ways) {
      const letTheProgramCome = await hold(page, /\/main[-.][^/]*$/);
      await page.setViewportSize({ width, height });
      await page.goto(to, { waitUntil: 'commit' });
      await expect(image(page)).toBeVisible();
      const before = await placeOfStill(page);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
      await expect(image(page)).toHaveAttribute('src', file);

      letTheProgramCome();
      await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
      await expect(page.locator('app-still')).toHaveCount(1);

      const after = await atRest(page, () => placeOfStill(page));
      expect(apart(after, before), `${to} in ${width} × ${height}`).toBeLessThan(1.5);
      await expect(still(page)).toHaveCount(1);
    }
  });

  test('is a car only where the picture shows it as it will be, else the hall', async ({ page }) => {
    await page.route('**/models/**', () => {});
    const [whole, side] = first.views;
    const paint = extraOf(first, 'paint');
    const rims = anotherOf(first, 'rims');
    const pictures = [
      [`?v=${whole.code}&o=${paint.code}`, fileOf(first, paint)],
      [`?v=${side.code}`, /hall/],
      [`?o=${paint.code}.${rims.code}`, /hall/],
    ] as const;
    for (const [query, file] of pictures) {
      const letTheProgramCome = await hold(page, /\/main[-.][^/]*$/);
      await page.goto(`/cars/${first.slug}${query}`, { waitUntil: 'commit' });
      // What the Worker says before the program comes, and what the program says after that.
      await expect(image(page), query).toHaveAttribute('src', file);

      letTheProgramCome();
      await expect(page.locator('app-still img'), query).toHaveAttribute('src', file);
      await expect(still(page)).toHaveCount(1);
    }
  });

  test('is not there for whoever has made a car of their own: no picture shows that one', async ({ page }) => {
    await page.route('**/models/**', () => {});
    await page.addInitScript(
      ([slug, code]) => localStorage.setItem('longhall.cars', JSON.stringify({ [slug]: code })),
      [first.slug, anotherOf(first, 'rims').code],
    );
    const letTheProgramCome = await hold(page, /\/main[-.][^/]*$/);
    await page.goto('/hall', { waitUntil: 'commit' });
    await expect(page.locator('app-root')).toBeAttached();
    await expect(still(page)).toHaveCount(0);

    letTheProgramCome();
    await expect(page.locator('app-loading-screen')).toBeVisible();
    await expect(still(page)).toHaveCount(0);
  });

  // On a slow line the hall takes seconds, and everything on the still picture looks ready.
  test('takes a press on "Walk on", and the visitor walks in as soon as the hall is there', async ({ page }) => {
    await withOnly(page, [first]);
    const letTheModelsCome = await hold(page, /\/models\//);
    await page.goto('/hall?quality=low');
    const hint = page.locator('app-hint p');
    await expect(still(page, 'hall')).toBeVisible();
    // There is nothing to walk through yet, so nothing teaches it.
    await expect(hint).toHaveCount(0);

    await page.getByRole('button', { name: 'Walk on' }).click();
    await expect(hint).toHaveText('You will walk in after the hall has loaded.');

    letTheModelsCome();
    await standsAt(page, { at: 'hall', position: 1 });
    await expect(page.getByText('Click a car to view it')).toBeVisible();
  });

  test('is not there on a page to read', async ({ page }) => {
    await page.route(/\/main[-.][^/]*$/, () => {}); // Only what index.html does by itself.

    await page.goto('/credits', { waitUntil: 'commit' });

    await expect(page.locator('app-root')).toBeAttached();
    await expect(still(page)).toHaveCount(0);
  });

  test('stays until the detailed car stands there before its lit wall, and does not come back', async ({ page }) => {
    await withOnly(page, [first]);
    const letTheDetailsCome = await hold(page, /\/(hero|lite)\.glb/);
    await page.goto(`/cars/${first.slug}?quality=low`);
    await standsAt(page, { at: 'car', slug: first.slug });
    await expect(still(page, 'car')).toBeVisible();

    letTheDetailsCome();
    await expect(still(page)).toHaveCount(0);

    const { models, walls } = (await showroom(page))!;
    expect(models).toContain(`${first.files}/lite.glb`);
    expect(walls.find(({ bay }) => bay === first.bay)?.open).toBe(1);
    await page.getByRole('link', { name: 'Longhall, to the hall' }).click();
    await standsAt(page, { at: 'hall' });
    await page.goBack();
    await standsAt(page, { at: 'car', slug: first.slug });
    await expect(still(page)).toHaveCount(0);
  });

  test('gives way as soon as somebody turns the car', async ({ page }) => {
    await withOnly(page, [first]);
    await page.route(/\/(hero|lite)\.glb/, () => {}); // The detailed model never comes.
    await page.goto(`/cars/${first.slug}?quality=low`);
    await standsAt(page, { at: 'car', slug: first.slug });
    await expect(still(page, 'car')).toBeVisible();

    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(420, 300, { steps: 4 });
    await page.mouse.up();

    await expect(still(page)).toHaveCount(0);
  });
});
