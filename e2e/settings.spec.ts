import { expect, Page } from '@playwright/test';
import { cars } from './catalogue';
import { test } from './showroom';

/** The panel "Settings". It needs no hall, so the models are kept away, and the tests are quick. */
test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

const [car] = cars;
const configurator = `/cars/${car.slug}/configure?v=side`;
const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const glide = (page: Page) => panel(page).getByRole('switch', { name: 'Glide from place to place' });
const level = (page: Page, name: string) => panel(page).getByRole('radio', { name });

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

test('nothing leaves the panel or the window, also with the text spacing that a reader may ask for', async ({
  page,
}) => {
  await page.goto('/hall');
  const outside = () =>
    page.evaluate(() => {
      const panel = document.querySelector('#settings')!;
      const { left, right, top, bottom } = panel.getBoundingClientRect();
      const found = [...panel.querySelectorAll('h2, h3, label, legend, dt, dd, button, button span')]
        .filter((part) => {
          const box = part.getBoundingClientRect();
          return box.width > 1 && (box.left < left || box.right > right);
        })
        .map((part) => part.textContent!.trim());
      if (panel.scrollWidth > panel.clientWidth) found.push('the panel scrolls sideways');
      if (panel.querySelector('.track')!.getBoundingClientRect().width < 36) found.push('the switch is squeezed');
      if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) found.push('the panel leaves the window');
      return found;
    });
  await settings(page).click();

  for (const spacing of ['', 'with more space']) {
    if (spacing) {
      await page.addStyleTag({
        content: '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
      });
    }
    for (const [width, height] of [[320, 568], [390, 664], [568, 320], [750, 331], [768, 954], [1366, 650]]) {
      await page.setViewportSize({ width, height });
      expect(await outside(), `${width} × ${height} ${spacing}`).toEqual([]);
    }
  }
});
