import { expect, Page } from '@playwright/test';
import { test } from './showroom';

/** The menu "Settings" in the footer. It needs no hall, so the models are kept away, and the tests are quick. */
test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

const configurator = '/cars/porsche-911-turbo-1975/configure?v=side';
const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const view = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Views' }).getByRole('button', { name, exact: true });

test('Escape closes the menu first, and leads back to the car only after that', async ({ page }) => {
  await page.goto(configurator);
  await settings(page).click();
  await expect(menu(page)).toBeVisible();
  await expect(settings(page)).toHaveAttribute('aria-expanded', 'true');

  await page.keyboard.press('Escape');

  await expect(menu(page)).toBeHidden();
  await expect(settings(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/\/configure\?v=side/);

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/cars/porsche-911-turbo-1975');
});

test('the menu works by keyboard, and closes on a click beside it', async ({ page }) => {
  await page.goto('/hall');
  await settings(page).focus();
  await page.keyboard.press('Enter');
  // The menu comes next, wherever the browser draws it.
  await page.keyboard.press('Tab');
  await expect(menu(page).getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(menu(page).getByRole('radio', { name: 'Automatic' })).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(menu(page).getByRole('radio', { name: 'High' })).toBeChecked();

  await page.mouse.click(300, 200);
  await expect(menu(page)).toBeHidden();
});

test('the number keys can be switched off, and stay off on the next visit', async ({ page }) => {
  await page.goto(configurator);
  await settings(page).click();
  await menu(page).getByRole('switch', { name: 'Keys 1 to 5 choose the view' }).click();
  await menu(page).getByRole('button', { name: 'Close' }).click();

  await page.keyboard.press('4');
  await page.reload();
  await expect(view(page, 'Side')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('4');
  await expect(view(page, 'Side')).toHaveAttribute('aria-pressed', 'true');

  await settings(page).click();
  await menu(page).getByRole('switch', { name: 'Keys 1 to 5 choose the view' }).click();
  await menu(page).getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('4');
  await expect(view(page, 'Rear')).toHaveAttribute('aria-pressed', 'true');
});

test('nothing leaves the menu or the window, also with the text spacing that a reader may ask for', async ({
  page,
}) => {
  await page.goto('/hall');
  const outside = () =>
    page.evaluate(() => {
      const menu = document.querySelector('#settings')!;
      const { left, right, top, bottom } = menu.getBoundingClientRect();
      const found = [...menu.querySelectorAll('h2, label, legend, p, button, button span')]
        .filter((part) => {
          const box = part.getBoundingClientRect();
          return box.width > 1 && (box.left < left || box.right > right);
        })
        .map((part) => part.textContent!.trim());
      if (menu.scrollWidth > menu.clientWidth) found.push('the menu scrolls sideways');
      if (menu.querySelector('.track')!.getBoundingClientRect().width < 36) found.push('the switch is squeezed');
      if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) found.push('the menu leaves the window');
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
