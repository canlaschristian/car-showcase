import { expect, Page } from '@playwright/test';
import { cars, standardOf, viewOf } from './catalogue';
import { share, sharing, tab, test } from './showroom';

/** The panel "Settings". It needs no hall, so the models are kept away, and the tests are quick. */
test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

const [car] = cars;
const configurator = `/cars/${car.slug}/configure?v=side`;
const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const glide = (page: Page) => panel(page).getByRole('switch', { name: 'Glide from place to place' });
// The words of the first one name a level too, such as "Automatic, now best".
const level = (page: Page, name: string) => panel(page).getByRole('radio', { name: new RegExp(`^${name}`) });

test('Escape closes the panel first, and leads back to the car only after that', async ({ page }) => {
  await page.goto(configurator);
  await settings(page).click();
  await expect(panel(page)).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(panel(page)).toBeHidden();
  await expect(settings(page)).toBeFocused();
  await expect(page).toHaveURL(/\/configure\?v=side/);

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(`/cars/${car.slug}`);
});

test('the panel works by keyboard, and stays open beside the picture until somebody closes it', async ({ page }) => {
  await page.goto('/hall');
  await settings(page).focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Settings' })).toBeFocused();
  for (const next of [panel(page).getByRole('button', { name: 'Close' }), glide(page), level(page, 'Automatic')]) {
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }

  await page.keyboard.press('ArrowDown');
  await expect(level(page, 'Best')).toBeChecked();

  await page.mouse.click(300, 200);
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await expect(panel(page)).toBeHidden();
});

test('what the visitor chooses stays for the next visit', async ({ page }) => {
  await page.goto('/hall');
  await settings(page).click();
  await glide(page).click();
  await level(page, 'Save battery').check();

  await page.reload();
  await settings(page).click();

  await expect(glide(page)).toHaveAttribute('aria-checked', 'false');
  await expect(level(page, 'Save battery')).toBeChecked();
});

test('the way back from the options closes "Share", and leaves the panel under it free', async ({ page }) => {
  const allOptions = page.getByRole('link', { name: 'All options' });
  await page.goto(`/cars/${car.slug}`);
  await allOptions.click();
  await share(page).click();
  await expect(sharing(page)).toBeVisible();

  await page.goBack();

  await expect(sharing(page)).toBeHidden();
  await expect(tab(page, 'The car')).toBeFocused();
  await allOptions.click();
  await expect(page).toHaveURL(/\/configure/);
});

test('nobody reaches the options while a panel lies over them', async ({ page }) => {
  const paint = page.getByRole('radio', { name: standardOf(car, 'paint').label });
  const view = page.getByRole('button', { name: viewOf(car, 'front').label });
  await page.goto(configurator);

  // Beside the picture a panel leaves the views to the visitor. On a phone it needs their place as well.
  for (const [width, height, views] of [[1366, 768, 1], [390, 664, 0]]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Settings', 'Share']) {
      const where = `${name} at ${width} × ${height}`;
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('.panel'), where).toHaveJSProperty('inert', true);
      await expect(view, where).toHaveCount(views);
      await paint.focus();
      await expect(paint, where).not.toBeFocused();

      await page.keyboard.press('Escape');
      await expect(page.locator('.panel'), where).toHaveJSProperty('inert', false);
      await expect(view, where).toHaveCount(1);
      await paint.focus();
      await expect(paint, where).toBeFocused();
    }
  }
});
