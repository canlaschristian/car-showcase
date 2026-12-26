import { expect } from '@playwright/test';
import { anotherOf, cars, codesOf, groupOf } from './catalogue';
import { arrival, brokenRules, tab, test, toggle, withOnly } from './showroom';

/**
 * Every page, by the rules of accessibility that axe can check, on a desktop and on a phone held upright. Sharing a
 * car, the page of a short link and the pages without 3D have the same check in their own files.
 */
const phone = { width: 390, height: 664 };
test.use({ viewport: { width: 1366, height: 650 } });

const [car] = cars;
// With other rims: the tab of their part says so on a phone, and the foot of the panel everywhere.
const changed = `o=${codesOf(car, anotherOf(car, 'rims'))}`;

for (const [address, more] of [
  ...[['/'], ['/hall'], [`/cars/${car.slug}`], [`/cars/${car.slug}/configure`, changed], ['/about/rows']],
]) {
  test(`${address} breaks no rule of accessibility over the 3D picture`, async ({ page }) => {
    // Fewer cars, so that the picture comes sooner without a graphics card.
    await withOnly(page, cars.slice(0, 2));
    await page.goto(`${address}?${['quality=low', more].filter(Boolean).join('&')}`);
    await arrival(page);
    // In the doorway and at a car a hint fades in, and half-way axe would find it too dark.
    if (address !== '/') await expect(page.locator('app-hint p')).toHaveCSS('opacity', '1');
    expect(await brokenRules(page)).toEqual([]);

    await page.setViewportSize(phone);
    expect(await brokenRules(page)).toEqual([]);

    if (!['/', '/hall'].includes(address)) {
      await page.getByRole('button', { name: 'Turn and zoom', exact: true }).click();
      // The hint fades away, and half-way it would be too dark again.
      await expect(page.locator('app-hint p')).toHaveCount(0);
      if (address.endsWith('/configure')) {
        await tab(page, 'Light').click();
        await toggle(page, groupOf(car, 'taillights')).click();
        await expect(page.locator('app-car-views .line')).toBeVisible();
      }
      expect(await brokenRules(page)).toEqual([]);
    }

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect(await brokenRules(page)).toEqual([]);
  });
}

for (const address of ['/about', '/credits', '/cars/nothing', '/nothing']) {
  test(`${address} breaks no rule of accessibility`, async ({ page }) => {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Its paints come with the cars, a moment after the heading.
    if (address === '/about') await expect(page.getByRole('table')).toBeVisible();
    expect(await brokenRules(page)).toEqual([]);

    await page.setViewportSize(phone);
    expect(await brokenRules(page)).toEqual([]);
  });
}

test('a notice over the picture and the list of cars break no rule of accessibility', async ({ page }) => {
  const [here, missing] = cars;
  await withOnly(page, [here, missing]);
  await page.route(`**/models/${missing.files}/**`, (route) => route.abort());
  await page.goto('/hall?quality=low');
  await arrival(page);
  await expect(page.getByRole('alert')).toContainText(`The ${missing.name} did not load completely.`);
  for (const size of [page.viewportSize()!, phone]) {
    await page.setViewportSize(size);
    expect(await brokenRules(page)).toEqual([]);

    await page.getByRole('button', { name: 'All cars' }).click();
    await expect(page.getByRole('link', { name: missing.name }).first()).toBeVisible();
    expect(await brokenRules(page)).toEqual([]);
    await page.keyboard.press('Escape');
  }
});

test('the pages break no rule of accessibility when the cars do not come', async ({ page }) => {
  await page.route('**/catalogue/catalogue.json', (route) => route.fulfill({ status: 500, body: '' }));
  for (const address of ['/', '/hall', '/about/rows']) {
    await page.goto(`${address}?quality=low`);
    await expect(page.getByRole('alert')).toContainText('The cars did not load.');
    expect(await brokenRules(page), address).toEqual([]);
  }
});

test('the page breaks no rule of accessibility while the hall loads, and when it does not come', async ({ page }) => {
  let answer: () => void = () => undefined;
  const late = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/models/**', async (route) => {
    await late;
    await route.abort();
  });

  await page.goto('/hall');
  await expect(page.getByRole('progressbar')).toBeVisible();
  expect(await brokenRules(page)).toEqual([]);

  answer();
  await expect(page.getByRole('alert')).toContainText('The hall did not load.');
  expect(await brokenRules(page)).toEqual([]);
});
