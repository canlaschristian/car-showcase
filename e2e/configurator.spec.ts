import { expect, Locator, Page, Route } from '@playwright/test';
import type { CarDto, OptionDto } from '../web/src/app/data/api/models';
import {
  anotherOf,
  Car,
  cars,
  codesOf,
  coloursOf,
  extraOf,
  money,
  onLow,
  Option,
  optionsOf,
  standardOf,
  totalOf,
  viewOf,
} from './catalogue';
import {
  asleep,
  blurCheaply,
  brokenRules,
  errorsOf,
  makeShortLink,
  option,
  radio,
  shortLink,
  showroom,
  standsAt,
  standsInDetail,
  test,
  toggle,
  total,
  viewButton,
  withOnly,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const [car, next] = cars;
const address = `/cars/${car.slug}/configure`;
/** The first car from its side, where most tests open its configurator. */
const side = { at: 'configure', slug: car.slug, view: { code: 'side' } };

/** The colour of a car's paint and of its light wall, as the engine shows them. A colour glides there in 0.6 s. */
async function looks(page: Page, { slug, bay }: Car = car): Promise<{ paint?: string; wall?: string }> {
  const state = await showroom(page);
  return {
    paint: state?.colors[slug]?.['Body_Paint'],
    wall: state?.walls.find((wall) => wall.bay === bay)?.color,
  };
}

/**
 * Waits until the first car and its light wall have the colours of this paint. On CI's processor the page can be
 * busy for seconds after the camera arrives, while it gets the car's shaders ready without a graphics card.
 */
async function looksLike(page: Page, paint: Option): Promise<void> {
  await expect.poll(() => looks(page)).toEqual(coloursOf(paint));
}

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

/** Goes from the standard option of a group to this one with the right arrow, past every option between them. */
async function arrowTo(page: Page, { code, group }: Option): Promise<void> {
  const options = optionsOf(car, group.code);
  const start = options.findIndex(({ isDefault }) => isDefault);
  // After the last one it goes on with the first.
  for (const each of [...options.slice(start + 1), ...options.slice(0, start)]) {
    await page.keyboard.press('ArrowRight');
    await expect(radio(page, each)).toBeFocused();
    if (each.code === code) return;
  }
}

test('a click on a paint turns the car and its light wall to the colour, and the address and the total follow', async ({
  page,
}) => {
  const paint = extraOf(car, 'paint');
  const errors = errorsOf(page);
  await page.goto(`${address}?quality=low&v=side`);
  await standsAt(page, side);
  await looksLike(page, standardOf(car, 'paint'));

  await option(page, paint).click();

  await expect(radio(page, paint)).toBeChecked();
  await expect(page).toHaveURL(`${address}?quality=low&v=side&o=${codesOf(car, paint)}`);
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);
  await looksLike(page, paint);
  expect(errors).toEqual([]);
});

test('a copied address opens the same car, options and view in a private window', async ({ page, browser }) => {
  const [paint, finish] = [extraOf(car, 'paint'), extraOf(car, 'finish')];
  const [rims, lightsOff] = [anotherOf(car, 'rims'), anotherOf(car, 'headlights')];
  const rear = viewOf(car, 'rear');
  await page.goto(`${address}?quality=low&v=side`);
  await standsAt(page, side);
  for (const each of [paint, finish, rims]) await option(page, each).click();
  await toggle(page, lightsOff.group).click();
  await viewButton(page, rear).click();
  const chosen = [paint, finish, rims, lightsOff];
  await expect(page).toHaveURL(`${address}?quality=low&v=rear&o=${codesOf(car, ...chosen)}`);
  await expect(total(page)).toHaveText(`Total ${totalOf(car, ...chosen)}`);

  // A new context shares nothing with the first, as a private window shares nothing with the other windows.
  const privately = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await blurCheaply(privately);
  const copy = await privately.newPage();
  await copy.goto(page.url());

  await standsAt(copy, { ...side, view: { code: 'rear' } });
  await expect(copy).toHaveURL(page.url());
  for (const each of [paint, finish, rims]) await expect(radio(copy, each)).toBeChecked();
  await expect(toggle(copy, lightsOff.group)).toHaveAttribute('aria-checked', 'false');
  await expect(viewButton(copy, rear)).toHaveAttribute('aria-pressed', 'true');
  await expect(total(copy)).toHaveText(`Total ${totalOf(car, ...chosen)}`);
  await looksLike(copy, paint);
  // The rims of the option stand on all four wheels.
  const file = rims.effects.find(({ action }) => action === 'model-swap')?.assetPath;
  await expect.poll(async () => (await showroom(copy))?.models).toContain(file);
  await privately.close();
});

test("an address with an unknown option opens with that group's standard option, and says so", async ({
  page,
}) => {
  const [paint, finish, rims] = [standardOf(car, 'paint'), anotherOf(car, 'finish'), standardOf(car, 'rims')];
  // No car has a pink paint, and these rims only other cars have.
  const own = optionsOf(car, 'rims').map(({ code }) => code);
  const [foreign] = cars.flatMap((each) => optionsOf(each, 'rims')).filter(({ code }) => !own.includes(code));
  await page.goto(`${address}?quality=low&v=side&o=paint-chrome-pink.${finish.code}.${foreign.code}`);

  await expect(page.getByText('This link asks for')).toHaveText(
    `This link asks for paint-chrome-pink and ${foreign.code}, which the ${car.card.model} does not have. ` +
      `${paint.group.label} shows ${paint.label}, its standard option. ` +
      `${rims.group.label} shows ${rims.label}, its standard option.`,
  );
  await expect(radio(page, paint)).toBeChecked();
  await expect(radio(page, rims)).toBeChecked();
  // What the car has, it shows.
  await expect(radio(page, finish)).toBeChecked();
  await expect(total(page)).toHaveText(`Total ${totalOf(car, finish)}`);
  await expect(page).toHaveURL(`${address}?quality=low&v=side&o=${codesOf(car, finish)}`);
  await standsAt(page, side);
  await looksLike(page, paint);
});

test('going to the next car and back keeps the choices of both', async ({ page }) => {
  const [paint, paintOfTheNext] = [extraOf(car, 'paint'), anotherOf(next, 'paint')];
  await page.goto(`${address}?quality=low&v=side`);
  await standsAt(page, side);
  await option(page, paint).click();
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);

  await page.getByRole('link', { name: 'Next car' }).click();
  await standsAt(page, { ...side, slug: next.slug });
  await expect(radio(page, standardOf(next, 'paint'))).toBeChecked();
  await option(page, paintOfTheNext).click();
  await page.getByRole('link', { name: 'Previous car' }).click();

  await standsAt(page, side);
  await expect(page).toHaveURL(`${address}?v=side&o=${codesOf(car, paint)}`);
  await expect(radio(page, paint)).toBeChecked();
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);
  await expect(page.getByRole('link', { name: 'Next car' })).toHaveAttribute(
    'href',
    `/cars/${next.slug}/configure?v=side&o=${codesOf(next, paintOfTheNext)}`,
  );
  await expect
    .poll(async () => [await looks(page), await looks(page, next)])
    .toEqual([coloursOf(paint), coloursOf(paintOfTheNext)]);
});

test('the browser keeps a car as the visitor has made it, in the hall and on its page', async ({ page }) => {
  const paint = extraOf(car, 'paint');
  await withOnly(page, [car]);
  await page.goto(`${address}?quality=low&v=side`);
  await standsAt(page, side);
  await option(page, paint).click();
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);

  // Each of these loads the page anew.
  await page.goto('/hall?quality=low');
  await standsAt(page, { at: 'hall' });
  await expect
    .poll(async () => (await showroom(page))?.colors[car.slug]?.['Body_Paint'])
    .toBe(coloursOf(paint).paint);

  await page.goto(`/cars/${car.slug}?quality=low`);
  await expect(radio(page, paint)).toBeChecked();
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);
});

test('everything in the configurator works by keyboard, and a screen reader hears the new total', async ({
  page,
}) => {
  const [paint, finish] = [extraOf(car, 'paint'), extraOf(car, 'finish')];
  await page.goto(`${address}?quality=low&v=side`);
  await standsAt(page, side);
  const announced = total(page);
  await expect(announced).toHaveAttribute('aria-atomic', 'true');

  await tabTo(page, viewButton(page, viewOf(car, 'rear')));
  await page.keyboard.press('Enter');
  await standsAt(page, { ...side, view: { code: 'rear' } });

  // Tab goes to the chosen option of a group, and the arrows choose another, as in every group of radio buttons.
  // They stay in the group: they do not take the visitor to the neighbouring car.
  await tabTo(page, radio(page, standardOf(car, 'paint')));
  await arrowTo(page, paint);
  await expect(radio(page, paint)).toBeChecked();
  await expect(announced).toHaveText(`Total ${totalOf(car, paint)}`);
  await page.keyboard.press('Tab');
  await expect(radio(page, standardOf(car, 'finish'))).toBeFocused();
  await arrowTo(page, finish);
  await expect(radio(page, finish)).toBeChecked();
  await expect(announced).toHaveText(`Total ${totalOf(car, paint, finish)}`);
  await expect(page).toHaveURL(`${address}?quality=low&v=rear&o=${codesOf(car, paint, finish)}`);

  const headlights = toggle(page, standardOf(car, 'headlights').group);
  await tabTo(page, headlights);
  await page.keyboard.press('Space');
  await expect(headlights).toHaveAttribute('aria-checked', 'false');

  await tabTo(page, page.getByRole('button', { name: 'Reset' }));
  await page.keyboard.press('Enter');
  await expect(announced).toHaveText(`Total ${totalOf(car)}`);
  await expect(page).toHaveURL(`${address}?quality=low&v=rear&o=${codesOf(car)}`);
  // The same button takes that back, and keeps the focus, so that the next Tab goes on from there.
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(announced).toHaveText(`Total ${totalOf(car, paint, finish)}`);
  await expect(headlights).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'Reset' })).toBeFocused();

  // Behind the last link of the page the bar on top comes again.
  await tabTo(page, page.getByRole('link', { name: 'Next car' }));
  await page.keyboard.press('Enter');
  await standsAt(page, { ...side, slug: next.slug, view: { code: 'rear' } });
});

test('the configurator breaks none of the rules of accessibility that axe checks', async ({ page }) => {
  const answer = page.waitForResponse(`**/api/v1/cars/${car.slug}`);
  await page.goto(`${address}?quality=low&v=side`);
  await standsInDetail(page, side, onLow);
  await answer;
  expect(await brokenRules(page)).toEqual([]);

  // With the panel "Share" over it, and all that this one can show.
  await makeShortLink(page);
  await expect(shortLink(page)).toBeVisible();
  expect(await brokenRules(page)).toEqual([]);
});

test('a paint that the data adds shows in the panel and paints the car, without a change of code', async ({
  page,
}) => {
  // As if the seed file had one paint more: the API's answer gets it. It has the effects of the standard paint, in
  // colours of its own.
  const like = standardOf(car, 'paint');
  const row: OptionDto = {
    code: 'paint-test-green',
    label: 'Test green',
    price: 700,
    isDefault: false,
    swatchHex: '#1F4D3A',
    effects: like.effects.map((effect) => ({
      ...effect,
      color: effect.targetKind === 'wall' ? '#2E8B57' : '#1F4D3A',
    })),
  };
  const paint: Option = { ...row, group: like.group, name: 'Test green + $700' };
  await page.route(`**/api/v1/cars/${car.slug}`, async (route) => {
    const response = await route.fetch();
    const answer: CarDto = await response.json();
    answer.optionGroups.find(({ code }) => code === 'paint')!.options.push(row);
    await route.fulfill({ response, json: answer });
  });
  await page.goto(`${address}?quality=low&v=side`);

  await option(page, paint).click();

  await expect(page).toHaveURL(`${address}?quality=low&v=side&o=${codesOf(car, paint)}`);
  await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);
  await standsAt(page, side);
  await looksLike(page, paint);
});

test.describe('the prices of today', () => {
  // These tests are about the API, not the hall. Readying the models in software blocks the page for seconds, and no
  // timer of the page fires meanwhile. Without the models the page's timers keep their time.
  test.beforeEach(async ({ page }) => {
    await page.route('**/models/**', (route) => route.abort());
  });

  // The only two tests that repeat prices of the seed files. Every other one works them out as the page does
  // (catalogue.ts), and a mistake that both make would show nowhere else. Whoever changes these prices changes them
  // here too.
  test('a car costs its base price and what each of its options costs extra', async ({ page }) => {
    const options = 'paint-lagoon-blue.finish-matte.rims-mesh.caliper-red';
    await page.goto(`/cars/porsche-911-turbo-1975/configure?o=${options}`);

    // 148,000 + 650 + 2,100 + 1,800 + 350
    await expect(total(page)).toHaveText('Total $152,900');
  });

  test('a price is written in whole dollars, with a comma between the thousands', async ({ page }) => {
    await page.goto('/cars/porsche-911-turbo-1975/configure');

    await expect(total(page)).toHaveText('Total $148,000');
    await expect(page.locator('label', { hasText: 'Lagoon blue' })).toHaveText('Lagoon blue + $650');
  });

  // What the page says about the car, its options and its price. An answer that does not come changes none of it.
  const words = (page: Page) => page.locator('.panel').innerText();

  for (const [answer, reply] of [
    ['no answer of the API', (route: Route) => route.abort()],
    [
      'another page in place of an answer',
      (route: Route) => route.fulfill({ contentType: 'text/html', body: '<h1>Hello</h1>' }),
    ],
  ] as const) {
    test(`with ${answer} the configurator works from the file, and makes no words about it`, async ({ page }) => {
      const paint = extraOf(car, 'paint');
      const asked = page.waitForRequest(`**/api/v1/cars/${car.slug}`);
      await page.route('**/api/**', reply);
      await page.goto(`${address}?quality=low&v=side`);
      await expect(total(page)).toHaveText(`Total ${totalOf(car)}`);
      const before = await words(page);

      await asked;
      // Longer than the page waits before it calls an API slow.
      await page.waitForTimeout(2500);
      expect(await words(page)).toBe(before);
      await option(page, paint).click();
      await expect(total(page)).toHaveText(`Total ${totalOf(car, paint)}`);
    });
  }

  test('the prices of today come when the API and its database have woken up, and the total follows', async ({
    page,
  }) => {
    let calls = 0;
    await page.route(`**/api/v1/cars/${car.slug}`, async (route) => {
      if (calls++ === 0) return route.fulfill(asleep);
      const response = await route.fetch();
      const answer: CarDto = await response.json();
      answer.card.basePrice += 650;
      return route.fulfill({ response, json: answer });
    });
    await page.clock.install();

    await page.goto(`${address}?quality=low&v=side`);
    await expect(total(page)).toHaveText(`Total ${totalOf(car)}`);
    // The second call comes 10 s after the first one.
    await expect.poll(() => calls).toBe(1);
    await page.clock.runFor(10_000);

    await expect(total(page)).toHaveText(`Total ${money(car.card.basePrice + 650)}`);
  });
});
