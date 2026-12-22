import AxeBuilder from '@axe-core/playwright';
import { expect, Locator, Page, test } from '@playwright/test';
import { errorsOf, showroom, standard, standsAt } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const slug = 'porsche-911-turbo-1975';
const bmw = 'bmw-m3-1986';
const porsche = `/cars/${slug}/configure`;
/** The Porsche from its side, where most tests open its configurator. */
const side = { at: 'configure', slug, view: { code: 'side' } };
/** The bay of each car, as the seed files place them. */
const bays: Record<string, string> = { [slug]: 'Bay_01', [bmw]: 'Bay_02' };

/** "paint-lagoon-blue" belongs to the group "paint". */
const groupOf = (code: string) => code.slice(0, code.indexOf('-'));
/** The standard options with these in place of their group's, in the order of the address. */
const withOptions = (...codes: string[]) =>
  standard
    .split('.')
    .map((code) => codes.find((other) => groupOf(other) === groupOf(code)) ?? code)
    .join('.');

/** The radio button of an option, by its name without its price: "Lagoon blue" is "Lagoon blue + $650". */
const radio = (page: Page, name: string) =>
  page.getByRole('radio', { name: new RegExp(`^${name}( \\+ \\$[\\d,]+)?$`) });
/** What a mouse clicks to choose an option: the label around its radio button, which only a screen reader sees. */
const option = (page: Page, name: string) => page.locator('label', { has: radio(page, name) });
/** The total, which a screen reader reads out each time it changes. */
const total = (page: Page) => page.locator('[aria-live="polite"]', { hasText: 'Total' });

/** The colour of a car's paint and of its light wall, as the engine shows them. A colour glides there in 0.6 s. */
async function looks(page: Page, car = slug): Promise<{ paint?: string; wall?: string }> {
  const state = await showroom(page);
  return {
    paint: state?.colors[car]?.['Body_Paint'],
    wall: state?.walls.find(({ bay }) => bay === bays[car])?.color,
  };
}

/**
 * Waits until a car's paint and light wall have these colours. On CI's processor the page can be busy for seconds
 * after the camera arrives, while it gets the car's shaders ready without a graphics card.
 */
async function looksLike(page: Page, expected: { paint: string; wall: string }, car = slug): Promise<void> {
  await expect.poll(() => looks(page, car), { timeout: 30_000 }).toEqual(expected);
}

/**
 * The page's words about its prices. While the browser readies the models without a graphics card, the page is
 * blocked for seconds at a time, longer on CI's processor, and nothing on it changes meanwhile. So a test waits
 * longer.
 */
const news = (page: Page) => page.getByRole('status');
const late = { timeout: 20_000 };

/** Presses Tab until the target has the focus, as someone without a mouse does. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab does not reach ${target}`);
}

test('a click on a paint turns the car and its light wall to the colour, and the address and the total follow', async ({
  page,
}) => {
  const errors = errorsOf(page);
  await page.goto(`${porsche}?quality=low&v=side`);
  await standsAt(page, side);
  await looksLike(page, { paint: '#b5121b', wall: '#d8232d' });

  await option(page, 'Lagoon blue').click();

  await expect(radio(page, 'Lagoon blue')).toBeChecked();
  await expect(page).toHaveURL(`${porsche}?quality=low&v=side&o=${withOptions('paint-lagoon-blue')}`);
  await expect(total(page)).toHaveText('Total $148,650');
  await looksLike(page, { paint: '#0b4f8a', wall: '#1e78d2' });
  expect(errors).toEqual([]);
});

test('a copied address opens the same car, options and view in a private window', async ({ page, browser }) => {
  await page.goto(`${porsche}?quality=low&v=side`);
  await standsAt(page, side);
  await option(page, 'Lagoon blue').click();
  await option(page, 'Matte').click();
  await option(page, 'Mesh').click();
  await page.getByRole('switch', { name: 'Headlights' }).click();
  await page.getByRole('button', { name: 'Rear' }).click();
  const chosen = withOptions('paint-lagoon-blue', 'finish-matte', 'rims-mesh', 'headlights-off');
  await expect(page).toHaveURL(`${porsche}?quality=low&v=rear&o=${chosen}`);
  await expect(total(page)).toHaveText('Total $152,550');

  // A new context shares nothing with the first, as a private window shares nothing with the other windows.
  const privately = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const copy = await privately.newPage();
  await copy.goto(page.url());

  await standsAt(copy, { ...side, view: { code: 'rear' } });
  await expect(copy).toHaveURL(page.url());
  for (const name of ['Lagoon blue', 'Matte', 'Mesh']) {
    await expect(radio(copy, name)).toBeChecked();
  }
  await expect(copy.getByRole('switch', { name: 'Headlights' })).toHaveAttribute('aria-checked', 'false');
  await expect(copy.getByRole('button', { name: 'Rear' })).toHaveAttribute('aria-pressed', 'true');
  await expect(total(copy)).toHaveText('Total $152,550');
  await looksLike(copy, { paint: '#0b4f8a', wall: '#1e78d2' });
  // The rims of the option stand on all four wheels.
  await expect
    .poll(async () => (await showroom(copy))?.models, { timeout: 30_000 })
    .toContain('rims/mesh/v1/rim.glb');
  await privately.close();
});

test("an address with an unknown option opens with that group's standard option, and says so", async ({
  page,
}) => {
  // No car has a pink paint, and only the BMW has the turbo rims.
  await page.goto(`${porsche}?quality=low&v=side&o=paint-chrome-pink.finish-matte.rims-turbo`);

  await expect(page.getByText('This link asks for')).toHaveText(
    'This link asks for paint-chrome-pink and rims-turbo, which the 911 Turbo does not have. ' +
      'Paint shows Signal red, its standard option. Rims shows Original, its standard option.',
  );
  await expect(radio(page, 'Signal red')).toBeChecked();
  await expect(radio(page, 'Original')).toBeChecked();
  // What the car has, it shows.
  await expect(radio(page, 'Matte')).toBeChecked();
  await expect(total(page)).toHaveText('Total $150,100');
  await expect(page).toHaveURL(`${porsche}?quality=low&v=side&o=${withOptions('finish-matte')}`);
  await standsAt(page, side);
  await looksLike(page, { paint: '#b5121b', wall: '#d8232d' });
});

test('going to the next car and back keeps the choices of both', async ({ page }) => {
  await page.goto(`${porsche}?quality=low&v=side`);
  await standsAt(page, side);
  await option(page, 'Lagoon blue').click();
  await expect(total(page)).toHaveText('Total $148,650');

  await page.getByRole('link', { name: 'Next car' }).click();
  await standsAt(page, { ...side, slug: bmw });
  await expect(radio(page, 'Signal red')).toBeChecked();
  await option(page, 'Paper white').click();
  await page.getByRole('link', { name: 'Previous car' }).click();

  await standsAt(page, side);
  await expect(page).toHaveURL(`${porsche}?v=side&o=${withOptions('paint-lagoon-blue')}`);
  await expect(radio(page, 'Lagoon blue')).toBeChecked();
  await expect(total(page)).toHaveText('Total $148,650');
  await expect(page.getByRole('link', { name: 'Next car' })).toHaveAttribute(
    'href',
    `/cars/${bmw}/configure?v=side&o=${withOptions('paint-paper-white')}`,
  );
  await expect
    .poll(async () => [await looks(page), await looks(page, bmw)], { timeout: 30_000 })
    .toEqual([
      { paint: '#0b4f8a', wall: '#1e78d2' },
      { paint: '#e9ebee', wall: '#f0b400' },
    ]);
});

test('everything in the configurator works by keyboard, and a screen reader hears the new total', async ({
  page,
}) => {
  await page.goto(`${porsche}?quality=low&v=side`);
  await standsAt(page, side);
  const announced = total(page);
  await expect(announced).toHaveAttribute('aria-atomic', 'true');

  // Tab goes to the chosen option of a group, and the arrows choose another, as in every group of radio buttons.
  // They stay in the group: they do not take the visitor to the neighbouring car.
  await tabTo(page, radio(page, 'Signal red'));
  await page.keyboard.press('ArrowLeft');
  await expect(radio(page, 'Lagoon blue')).toBeFocused();
  await expect(radio(page, 'Lagoon blue')).toBeChecked();
  await expect(announced).toHaveText('Total $148,650');
  await page.keyboard.press('Tab');
  await expect(radio(page, 'Gloss')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, 'Metallic')).toBeChecked();
  await expect(announced).toHaveText('Total $149,550');
  await expect(page).toHaveURL(
    `${porsche}?quality=low&v=side&o=${withOptions('paint-lagoon-blue', 'finish-metallic')}`,
  );

  // An option has the focus now, and the numbers still show the views.
  await page.keyboard.press('2');
  await expect(page.getByRole('button', { name: 'Front' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(page.getByRole('button', { name: 'Side' })).toHaveAttribute('aria-pressed', 'true');
  await expect(radio(page, 'Metallic')).toBeFocused();

  const headlights = page.getByRole('switch', { name: 'Headlights' });
  await tabTo(page, headlights);
  await page.keyboard.press('Space');
  await expect(headlights).toHaveAttribute('aria-checked', 'false');

  const reset = page.getByRole('button', { name: 'Standard options' });
  await tabTo(page, reset);
  await page.keyboard.press('Enter');
  await expect(announced).toHaveText('Total $148,000');
  await expect(page).toHaveURL(`${porsche}?quality=low&v=side&o=${standard}`);
  // The button keeps the focus, so that the next Tab goes on from there and not from the top of the page.
  await expect(reset).toBeFocused();

  await tabTo(page, page.getByRole('button', { name: 'Rear' }));
  await page.keyboard.press('Enter');
  await standsAt(page, { ...side, view: { code: 'rear' } });
  await tabTo(page, page.getByRole('link', { name: 'Next car' }));
  await page.keyboard.press('Enter');
  await standsAt(page, { ...side, slug: bmw, view: { code: 'rear' } });
});

test('the configurator breaks none of the rules of accessibility that axe checks', async ({ page }) => {
  await page.goto(`${porsche}?quality=low&v=side`);
  await standsAt(page, side);
  await expect(news(page)).toContainText('These are the prices of today.', late);

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();

  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`),
  ).toEqual([]);
});

test('a paint that the data adds shows in the panel and paints the car, without a change of code', async ({
  page,
}) => {
  // As if the seed file had one paint more: the API's answer gets it. Its effects are those of Lagoon blue, in
  // its own colours.
  await page.route(`**/api/v1/cars/${slug}`, async (route) => {
    const response = await route.fetch();
    const car: { optionGroups: { code: string; options: Paint[] }[] } = await response.json();
    const paints = car.optionGroups.find(({ code }) => code === 'paint')?.options ?? [];
    const blue = paints.find(({ code }) => code === 'paint-lagoon-blue');
    if (blue) {
      paints.push({
        ...blue,
        code: 'paint-racing-green',
        label: 'Racing green',
        price: 700,
        swatchHex: '#1F4D3A',
        effects: blue.effects.map((effect) => ({
          ...effect,
          color: effect.targetKind === 'wall' ? '#2E8B57' : '#1F4D3A',
        })),
      });
    }
    await route.fulfill({ response, json: car });
  });
  await page.goto(`${porsche}?quality=low&v=side`);
  await expect(news(page)).toContainText('These are the prices of today.', late);

  await option(page, 'Racing green').click();

  await expect(page).toHaveURL(`${porsche}?quality=low&v=side&o=${withOptions('paint-racing-green')}`);
  await expect(total(page)).toHaveText('Total $148,700');
  await standsAt(page, side);
  await looksLike(page, { paint: '#1f4d3a', wall: '#2e8b57' });
});

/** An option of the API's answer, as far as the test of a new paint needs it. */
interface Paint {
  code: string;
  label: string;
  price: number;
  swatchHex: string | null;
  effects: { targetKind: string; color: string | null }[];
}

test.describe('the prices of today', () => {
  // These tests are about the API's words, not the hall. Readying the models in software blocks the page for seconds,
  // and no timer of the page fires meanwhile: the switch to "waking up" came after 6.7 s instead of 2 s on this
  // computer, and after more than 20 s on CI. Without the models the page's timers keep their time.
  test.beforeEach(async ({ page }) => {
    await page.route('**/models/**', (route) => route.abort());
  });

  test('without the API the configurator works from the file, and says so', async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort());
    await page.goto(`${porsche}?quality=low&v=side`);

    await expect(news(page)).toHaveText('Prices of the last update. Trying to reach the API.', late);
    await expect(total(page)).toHaveText('Total $148,000');
    await option(page, 'Lagoon blue').click();
    await expect(total(page)).toHaveText('Total $148,650');
  });

  test('the configurator does not mistake another page for an answer of the API', async ({ page }) => {
    await page.route(`**/api/v1/cars/${slug}`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Hello</h1>' }),
    );
    await page.goto(`${porsche}?quality=low&v=side`);

    await expect(news(page)).toHaveText('Prices of the last update. Trying to reach the API.', late);
    await expect(total(page)).toHaveText('Total $148,000');
  });

  test('the configurator says when API and database are waking up, and then shows the prices of today', async ({
    page,
  }) => {
    let answerFirstCall: (() => void) | undefined;
    await page.route(
      `**/api/v1/cars/${slug}`,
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

    await page.goto(`${porsche}?quality=low&v=side`);
    await expect(news(page)).toContainText('Asking');
    // After 2 s without an answer.
    await expect(news(page)).toHaveText('Prices of the last update. The API is waking up.', late);
    answerFirstCall?.();
    await expect(news(page)).toHaveText('Prices of the last update. The database is waking up.', late);
    // The second call comes after the 10 s that the answer asked for, and reaches the API.
    await expect(news(page)).toContainText('These are the prices of today.', { timeout: 30_000 });
  });
});
