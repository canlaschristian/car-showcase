import { expect, test } from '@playwright/test';
import { cars, extraOf, standardOf, totalOf } from './catalogue';
import { brokenRules, option, radio, total } from './showroom';

/** A browser that may not draw in 3D, as one with a blocked graphics card. The page shows still pictures then. */
test.use({
  launchOptions: ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--disable-3d-apis'] } : {}),
});
// Only Chromium has a switch for that.
test.beforeEach(async ({ page, browserName }) => {
  if (browserName !== 'chromium') {
    await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null));
  }
});

const note = 'This browser cannot draw in 3D (no WebGL 2). The picture does not follow your choices.';

for (const { slug, name, views } of cars) {
  test(`without 3D the ${name} has a picture, whole on every screen, beside its panel`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    for (const [width, height] of [[1366, 650], [768, 1024], [390, 664], [750, 331]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`/cars/${slug}/configure`);
      const picture = page.getByRole('img', { name: `${name}, ${views[0].label.toLowerCase()} view` });
      await expect(picture).toBeVisible();
      await expect(page.getByText(note)).toBeInViewport({ ratio: 1 });

      // The car stands in the middle 70% of the picture. The page may cut off no more than the rest.
      const seen = await picture.evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        const { naturalWidth, naturalHeight, clientWidth, clientHeight } = image;
        const [x, y] = [clientWidth / naturalWidth, clientHeight / naturalHeight];
        const scale = getComputedStyle(image).objectFit === 'cover' ? Math.max(x, y) : Math.min(x, y);
        return Math.min(x / scale, y / scale);
      });
      expect(seen, `${width} × ${height}`).toBeGreaterThan(0.7);
      // The picture ends where the panel begins: on its left side, or on an upright phone above it and its handle.
      const panel = (await page.getByRole('region', { name: 'Configure the' }).boundingBox())!;
      const box = (await picture.boundingBox())!;
      const gap = Math.max(panel.x - (box.x + box.width), panel.y - (box.y + box.height));
      expect(gap, `${width} × ${height}`).toBeGreaterThan(-1);
      expect(gap, `${width} × ${height}`).toBeLessThan(24);
    }

    expect(errors).toEqual([]);
  });
}

test('without 3D the configurator works as ever, except for the views', async ({ page }) => {
  const [car] = cars;
  const [standard, paint] = [standardOf(car, 'paint'), extraOf(car, 'paint')];
  await page.goto(`/cars/${car.slug}/configure`);
  await expect(total(page)).toContainText(totalOf(car));

  await option(page, paint).click();

  await expect(radio(page, paint)).toBeChecked();
  await expect(total(page)).toContainText(totalOf(car, paint));
  await expect(page).toHaveURL(new RegExp(paint.code));
  // The words of the picture are those of the car that it shows.
  await expect(page.getByRole('img', { name: `${standard.group.label}: ${standard.label}` })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Specifications' })).toBeAttached();
  expect(await brokenRules(page)).toEqual([]);
  await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
});

test('without 3D the street and the hall say why they are dark, and lead to the cars', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('This browser cannot draw the hall in 3D')).toBeVisible();

  await page.getByRole('link', { name: 'Open the hall' }).click();
  await expect(page).toHaveURL('/hall');
  await expect(page.getByText('This browser cannot draw the hall in 3D')).toBeVisible();

  const { slug, name, views } = cars.at(-1)!;
  await page.getByRole('link', { name }).click();
  await expect(page).toHaveURL(`/cars/${slug}`);
  await expect(page.getByRole('img', { name: `${name}, ${views[0].label.toLowerCase()} view` })).toBeVisible();
});
