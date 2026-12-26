import { expect, Locator, Page } from '@playwright/test';
import { anotherOf, cars, coloursOf, optionsOf, standardOf } from './catalogue';
import { errorsOf, looks, paintByName, showroom, standsAt, tab, test, withOnly } from './showroom';

/** The page where a visitor changes the rows of a paint and watches the car follow. */
const [car, next] = cars;
const { slug } = car;
const address = '/about/rows';
const [own, other] = [standardOf(car, 'paint'), anotherOf(car, 'paint')];
/** The paint that the visitor has given this car before. */
const mine = optionsOf(car, 'paint').find(({ code }) => ![own.code, other.code].includes(code))!;

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick, and one car is enough.
test.use({ viewport: { width: 640, height: 360 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('longhall.quality', 'low'));
  await withOnly(page, [car]);
});

const colour = (page: Page, part: string) => page.getByRole('textbox', { name: `Colour of ${part}` });
const statement = (page: Page) => page.locator('.panel pre');
const box = async (part: Locator) => (await part.boundingBox())!;

test('whoever changes a row sees the car follow, and nothing of it leaves the browser or stays there', async ({
  page,
}) => {
  const kept = JSON.stringify({ [slug]: mine.code });
  await page.addInitScript((kept) => localStorage.setItem('longhall.cars', kept), kept);
  const errors = errorsOf(page);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.goto('/about');
  await paintByName(page, other).click();

  await page.getByRole('link', { name: 'Change a row yourself' }).click();

  await expect(page).toHaveURL(`${address}?paint=${other.code}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Change a row' })).toBeFocused();
  await standsAt(page, { at: 'car', slug });
  await expect.poll(() => looks(page, car)).toEqual(coloursOf(other));

  await colour(page, 'Body_Paint').fill('#74897A');
  await expect.poll(() => looks(page, car)).toEqual({ ...coloursOf(other), paint: '#74897a' });
  await expect(statement(page)).toContainText("SET ColorHex = '#74897A'");

  // The browser's own field for a colour.
  await page.getByLabel('Pick a colour for Light_Wall').fill('#1f5b45');
  await expect.poll(() => looks(page, car)).toEqual({ paint: '#74897a', wall: '#1f5b45' });
  await expect(colour(page, 'Light_Wall')).toHaveValue('#1F5B45');

  await page.getByRole('button', { name: 'Put it back' }).click();
  await expect.poll(() => looks(page, car)).toEqual(coloursOf(other));

  // The car in the hall is the visitor's own, as it was.
  await colour(page, 'Body_Paint').fill('#74897A');
  await page.getByRole('link', { name: 'Longhall, to the hall' }).click();
  await standsAt(page, { at: 'hall' });
  await expect.poll(() => looks(page, car)).toEqual(coloursOf(mine));

  expect(asked.filter((path) => path.startsWith('/api/'))).toEqual([]);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
    'longhall.been-in-the-hall': expect.any(String),
    'longhall.cars': kept,
    'longhall.quality': 'low',
  });
  expect(errors).toEqual([]);
  expect((await showroom(page))?.problems).toEqual([]);
});

test('the keyboard alone changes a row, and Escape leads back only from outside the fields', async ({
  page,
  browserName,
}) => {
  await page.goto('/about');
  await page.getByRole('link', { name: 'Change a row yourself' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  // "Put it back" has nothing to put back, and says so. Then come the paints and the fields. Safari's Tab key passes by
  // every field that picks a colour, but the one beside it takes the same.
  const picker = browserName === 'webkit' ? [] : ['Pick a colour for Body_Paint'];
  for (const name of ['Put it back', own.label, ...picker, 'Colour of Body_Paint']) {
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(name);
  }
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('#7489');
  await page.keyboard.press('Enter');
  await expect(colour(page, 'Body_Paint')).toHaveAttribute('aria-invalid', 'true');
  await expect(colour(page, 'Body_Paint')).toHaveAccessibleDescription(
    `Write it like ${coloursOf(own).paint.toUpperCase()}`,
  );
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(address);
  await page.keyboard.type('7a');
  await expect(colour(page, 'Body_Paint')).not.toHaveAttribute('aria-invalid');
  await expect(statement(page)).toContainText("SET ColorHex = '#74897A'");

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Escape');

  await expect(page).toHaveURL('/about');
  await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeFocused();
});

test('both rows of a paint show at once under the picture of a phone, whatever they say', async ({ page }) => {
  await page.route('**/models/**', (route) => route.abort());
  for (const [width, height] of [[390, 664], [375, 548], [360, 640], [320, 568], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.goto(address);
    await page.evaluate(() => document.fonts.ready);
    const size = `${width} × ${height}`;
    const table = page.getByRole('table');
    const [field, foot] = [await box(colour(page, 'Light_Wall')), await box(page.locator('footer.line'))];
    expect(field.y + field.height, size).toBeLessThan(foot.y);
    const { height: before } = await box(table);

    await colour(page, 'Body_Paint').fill('#12');
    await colour(page, 'Body_Paint').press('Enter');
    await colour(page, 'Light_Wall').fill('#123456');

    await expect(page.getByText('Write it like #'), size).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('was #'), size).toBeInViewport({ ratio: 1 });
    // Their lines have been there all the time.
    expect((await box(table)).height, size).toBe(before);
  }
});

test('without WebGL 2 the rows are there, and the page does not promise a car that follows', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(address);

  await expect(page.getByRole('region', { name: 'Showroom' })).toContainText('The picture keeps the stored colours.');
  await expect(page.locator('caption')).toHaveText('Its rows in the table OptionEffects.');
  await colour(page, 'Body_Paint').fill('#74897A');
  await expect(statement(page)).toContainText("SET ColorHex = '#74897A'");
});

test('the way to the next car leads to its own page', async ({ page }) => {
  await page.unrouteAll();
  await withOnly(page, [car, next]);
  await page.goto(address);

  await page.getByRole('link', { name: 'Next car' }).click();

  await expect(page).toHaveURL(`/cars/${next.slug}`);
  await expect(tab(page, 'The car')).toHaveAttribute('aria-current', 'page');
});
