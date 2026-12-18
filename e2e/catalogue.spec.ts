import { expect, test } from '@playwright/test';

const porsche = '/cars/porsche-911-turbo-1975/configure';
// Unpublished in milestone 3, because it has no model yet. Its share links must still lead somewhere.
const bmw = '/cars/bmw-m3-1986/configure';
const apiCall = '**/api/v1/cars/*';

test('a visitor goes from the list to the car and back', async ({ page }) => {
  // The step to the next car is a component test of the configurator: only one car is published.
  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('link', { name: 'Porsche 911 Turbo' }).click();
  await expect(page).toHaveURL(porsche);
  await expect(page).toHaveTitle('Porsche 911 Turbo · Longhall');
  await expect(page.getByRole('heading', { name: 'Porsche 911 Turbo' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Longhall' })).toBeVisible();
});

test('a car shows its figures, its options and the prices of the API', async ({ page }) => {
  await page.goto(porsche);

  await expect(page.getByRole('status')).toHaveText('These are the prices of today.');
  await expect(page.getByText('From $148,000')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Options' })).toContainText('Lagoon blue + $650');
  await expect(page.getByRole('region', { name: 'Figures' })).toContainText('Power');
});

test('list and car work without the API, and the page says so', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());

  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('link', { name: 'Porsche 911 Turbo' }).click();

  await expect(page.getByText('From $148,000')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('The API cannot be reached.');
});

test('the page does not mistake another page for an answer of the API', async ({ page }) => {
  await page.route(apiCall, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Hello</h1>' }),
  );

  await page.goto(porsche);

  await expect(page.getByRole('status')).toContainText('The API cannot be reached.');
  await expect(page.getByText('From $148,000')).toBeVisible();
});

test('the page says when API and database are waking up, and then shows the prices of today', async ({
  page,
}) => {
  await page.clock.install();
  let answerFirstCall: (() => void) | undefined;
  await page.route(
    apiCall,
    async (route) => {
      await new Promise<void>((answer) => (answerFirstCall = answer));
      await route.fulfill({
        status: 503,
        headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '10' },
        body: '{}',
      });
    },
    { times: 1 },
  );

  await page.goto(porsche);
  await expect(page.getByRole('status')).toContainText('Asking');
  await page.clock.runFor('00:02');
  await expect(page.getByRole('status')).toContainText('API and database are waking up');

  answerFirstCall?.();
  await expect(page.getByRole('status')).toContainText('its database is still waking up');

  await page.clock.runFor('00:10');
  await expect(page.getByRole('status')).toHaveText('These are the prices of today.');
});

test('an unknown address leads back to the cars', async ({ page }) => {
  await page.goto('/garage');
  await expect(page.getByRole('heading')).toHaveText('There is nothing at this address.');

  await page.goto('/cars/unknown/configure');
  await expect(page.getByRole('heading')).toHaveText('This car is not in the showroom.');

  await page.getByRole('link', { name: 'All cars' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('a car that has left the showroom says so, also behind an old share link', async ({
  page,
}) => {
  await page.goto(bmw);

  await expect(page.getByRole('heading')).toHaveText('This car is not in the showroom.');
});
