import { expect, Page, test } from '@playwright/test';
import { Car, cars, extraOf, totalOf } from './catalogue';
import { brokenRules, misplaced, option, radio, total, wordsTouchInTheHall } from './showroom';
import { atRest, placeOfStill } from './still-pictures';

/** A browser that may not draw in 3D, as one with a blocked graphics card. The page shows still pictures then. */
test.use({
  launchOptions: ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--disable-3d-apis'] } : {}),
});
// Only Chromium has a switch for that.
test.beforeEach(async ({ page, browserName }) => {
  if (browserName !== 'chromium') {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
        return kind === '2d' ? getContext.call(this, kind) : null;
      } as typeof getContext;
    });
  }
});

/**
 * Lets the 3D engine come, and refuses it the canvas of the page. The program tries one outside the page first, and
 * that one lets it believe that this browser can draw in 3D.
 */
async function refuseTheCanvas(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    // It stays, whichever script comes first: in other browsers the one above takes 3D away from every canvas.
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string) {
        if (kind === '2d') return getContext.call(this, kind);
        return this.isConnected ? null : { getExtension: () => null };
      },
      writable: false,
    });
  });
}

const note = 'This browser cannot draw in 3D (no WebGL 2). The picture follows only the paint.';
const photoOf = (page: Page, { name, views }: Car) =>
  page.getByRole('img', { name: `${name}, ${views[0].label.toLowerCase()} view` });
const street = (page: Page) => page.getByRole('img', { name: 'The street before the hall' });
const hall = (page: Page) => page.getByRole('img', { name: 'The hall from its doorway' });

/** What the bar, the panel and the last line leave free. In a low window the last line lies further down on the page. */
const freePart = (page: Page) =>
  page.evaluate(() => {
    const parts = ['app-top-bar header', '.panel', 'footer.line'];
    const [bar, panel, line] = parts.map((part) => document.querySelector(part)!.getBoundingClientRect());
    const [right, end] = panel.left > 1 ? [panel.left, line.top] : [innerWidth, panel.top];
    return { top: bar.bottom, right, bottom: Math.min(end, innerHeight) };
  });

for (const car of cars) {
  const { slug, name } = car;
  test(`without 3D the ${name} has a picture, whole on every screen, beside its panel`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    for (const [width, height] of [[1366, 650], [768, 1024], [390, 664], [750, 331]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`/cars/${slug}/configure`);
      const picture = photoOf(page, car);
      await expect(picture).toBeVisible();
      await expect(page.getByText(note)).toBeInViewport({ ratio: 1 });

      // How far the car reaches from the middle of the picture stands in the styles that lay it (web/src/index.html).
      const { x, y, metre } = await atRest(page, () => placeOfStill(page));
      const box = (await picture.locator('img').boundingBox())!;
      const [across, up] = await picture.locator('img').evaluate((image) => {
        const styles = getComputedStyle(image);
        return ['--reaches', '--half-height'].map((name) => parseFloat(styles.getPropertyValue(name)));
      });
      const free = await freePart(page);
      const size = `${width} × ${height}`;
      expect(Math.min(x - across * metre, free.right - x - across * metre), size).toBeGreaterThan(-1);
      // Above and below the car there is room, and the upper 3 px of the last line are empty.
      expect(Math.min(y - up * metre - free.top, free.bottom - y - up * metre), size).toBeGreaterThan(-4);
      // And the picture goes on to every edge of it.
      const beyond = [-box.x, free.top - box.y, box.x + box.width - free.right, box.y + box.height - free.bottom];
      expect(Math.min(...beyond), size).toBeGreaterThan(-1);
    }

    expect(errors).toEqual([]);
  });
}

test('without 3D the configurator works as ever, except for the views', async ({ page }) => {
  const [car] = cars;
  const paint = extraOf(car, 'paint');
  await page.goto(`/cars/${car.slug}/configure`);
  await expect(total(page)).toContainText(totalOf(car));

  await option(page, paint).click();

  await expect(radio(page, paint)).toBeChecked();
  await expect(total(page)).toContainText(totalOf(car, paint));
  await expect(page).toHaveURL(new RegExp(paint.code));
  // The picture is another one, and so are its words.
  const picture = page.getByRole('img', { name: `${paint.group.label}: ${paint.label}` });
  await expect(picture).toBeVisible();
  await expect(picture.locator('img')).toHaveAttribute('src', new RegExp(paint.code));
  expect(await brokenRules(page)).toEqual([]);
  await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
});

test('without 3D the street and the hall have their pictures, say why they do not move, and lead to the cars', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('This browser cannot draw the hall in 3D')).toBeVisible();
  await expect(street(page)).toBeVisible();

  await page.getByRole('link', { name: 'Open the hall' }).click();
  await expect(page).toHaveURL('/hall');
  await expect(page.getByText('This browser cannot draw the hall in 3D')).toBeVisible();
  await expect(hall(page)).toBeVisible();
  await expect(street(page)).toHaveCount(0);

  const last = cars.at(-1)!;
  await page.getByRole('link', { name: last.name }).click();
  await expect(page).toHaveURL(`/cars/${last.slug}`);
  await expect(photoOf(page, last)).toBeVisible();
});

test('an engine that cannot start leaves a photo of the car, and the rest works as ever', async ({ page }) => {
  await refuseTheCanvas(page);
  const [car] = cars;
  const paint = extraOf(car, 'paint');
  const words = page.getByRole('alert');
  await page.goto(`/cars/${car.slug}/configure`);
  await expect(words).toContainText('There is no 3D picture right now. This is a photo, and follows only the paint.');
  await expect(words).toContainText('Options, prices and sharing work as always.');

  await option(page, paint).click();

  await expect(radio(page, paint)).toBeChecked();
  await expect(total(page)).toContainText(totalOf(car, paint));
  await expect(page).toHaveURL(new RegExp(paint.code));
  expect(await brokenRules(page)).toEqual([]);

  // The words lie on the photo, and hide less than half of what shows of it.
  for (const [width, height] of [[1366, 650], [768, 1024], [360, 640], [750, 331]]) {
    await page.setViewportSize({ width, height });
    const size = `${width} × ${height}`;
    await expect(words, size).toBeInViewport({ ratio: 1 });
    const measure = async () => {
      const [note, { top, right, bottom }] = [(await words.boundingBox())!, await freePart(page)];
      return [note.x + note.width - right, (note.y + note.height - top) / (bottom - top)];
    };
    await expect.poll(async () => (await measure())[0], size).toBeLessThan(0);
    await expect.poll(async () => (await measure())[1], size).toBeLessThan(0.5);
  }
});

test('an engine that cannot start leaves every place its picture, and starts anew when the visitor asks', async ({
  page,
}) => {
  await refuseTheCanvas(page);
  const words = page.getByRole('alert');
  await page.goto('/');
  await expect(words).toContainText('There is no 3D picture right now. Each car shows a photo instead.');
  await expect(street(page)).toBeVisible();
  expect(await brokenRules(page)).toEqual([]);

  await page.getByRole('link', { name: 'Open the hall' }).click();
  await expect(page).toHaveURL('/hall');
  await expect(words).toContainText('There is no 3D picture right now.');
  await expect(hall(page)).toBeVisible();
  expect(await brokenRules(page)).toEqual([]);

  const last = cars.at(-1)!;
  await page.getByRole('link', { name: last.name }).click();
  await expect(photoOf(page, last)).toBeVisible();

  // Only a new page gets a new canvas.
  const loaded = page.waitForEvent('load');
  await words.getByRole('button', { name: 'Try the 3D picture again' }).click();
  await loaded;
  await expect(page).toHaveURL(`/cars/${last.slug}`);
  await expect(words).toContainText('There is no 3D picture right now.');

  // Nobody has seen the hall yet, so the next visit begins on the street again.
  await page.goto('/');
  await expect(street(page)).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('on the street the words about the lost picture leave the name of the hall free, beside it', async ({ page }) => {
  await refuseTheCanvas(page);
  await page.goto('/');
  await expect(page.getByRole('alert')).toBeVisible();
  const parts = { 'The notice': 'app-showroom-canvas .notice', 'the words of the page': 'app-entrance .invitation' };

  for (const [width, height] of [[1920, 1080], [1366, 650], [1280, 513], [844, 390], [750, 331], [568, 320]]) {
    await page.setViewportSize({ width, height });
    const size = `${width} × ${height}`;
    expect(await misplaced(page, parts, height <= 512), size).toEqual([]);
    const picture = (await street(page).locator('img').boundingBox())!;
    const notice = (await page.locator('app-showroom-canvas .notice').boundingBox())!;
    // LONGHALL begins at 43% of the picture's width.
    expect(notice.x + notice.width, size).toBeLessThan(picture.x + 0.43 * picture.width);
    const over = await page.getByRole('button', { name: 'Try the 3D picture again' }).evaluate((button) => {
      const [own, around] = [button.getBoundingClientRect(), button.parentElement!.getBoundingClientRect()];
      return own.right - around.right;
    });
    expect(over, size).toBeLessThan(0);
  }
});

test('in the hall the words about the lost picture and their button stand free, also in the smallest windows', async ({
  page,
}) => {
  await refuseTheCanvas(page);
  await page.goto('/hall');
  const again = page.getByRole('button', { name: 'Try the 3D picture again' });
  await expect(again).toBeVisible();

  expect(await wordsTouchInTheHall(page)).toEqual([]);

  // On a phone the button is narrower, and its words take two lines.
  for (const path of ['/hall', `/cars/${cars[0].slug}`, '/']) {
    await page.goto(path);
    for (const width of [430, 390, 320, 240, 195, 180]) {
      await page.setViewportSize({ width, height: 640 });
      await expect(again).toBeVisible();
      const over = await again.evaluate((button) => button.scrollWidth - button.clientWidth);
      expect(over, `${path} at ${width} px`).toBe(0);
    }
  }
});

test('a browser that refuses 3D after a graphics card that has given up keeps the photo and the button', async ({
  page,
}) => {
  // Chromium does so for two minutes when its graphics process has crashed more than once.
  await page.goto('/credits');
  await page.evaluate(() => sessionStorage.setItem('longhall.lost-card', '1'));
  const [car] = cars;
  const words = page.getByRole('alert');

  await page.goto(`/cars/${car.slug}`);
  await expect(words).toContainText('This is a photo, and follows only the paint.');
  await expect(photoOf(page, car)).toBeVisible();

  const loaded = page.waitForEvent('load');
  await words.getByRole('button', { name: 'Try the 3D picture again' }).click();
  await loaded;
  await expect(words).toContainText('This is a photo, and follows only the paint.');
  await expect(page.getByText('no WebGL 2')).toHaveCount(0);
});
