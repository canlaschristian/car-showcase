import { randomInt, randomUUID } from 'node:crypto';
import { expect, Page } from '@playwright/test';
import { anotherOf, cars, codesOf, coloursOf, extraOf, onLow, standardOf, totalOf, viewOf } from './catalogue';
import {
  asleep,
  blurCheaply,
  brokenRules,
  errorsOf,
  option,
  radio,
  save,
  saved,
  showroom,
  standsInDetail,
  test,
  total,
  viewButton,
} from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

const [car, next] = cars;
const { slug } = car;
const address = `/cars/${slug}/configure`;
/** The calls of the page that save a build, and those that open one. */
const saving = '**/api/v1/builds/*';
const opening = '**/api/v1/builds/by-code/*';

/**
 * The address of a visitor of its own for each test, because all visitors with one address share ten saves a minute.
 * The Worker believes it only here: Cloudflare writes this header itself.
 */
const newVisitor = () =>
  ({ 'CF-Connecting-IP': `2001:db8:${randomInt(0x10000).toString(16)}:${randomInt(0x10000).toString(16)}::1` });
test.beforeEach(({ page }) => page.setExtraHTTPHeaders(newVisitor()));

/** The short link that the page shows. */
const shortLink = (page: Page) => saved(page).getByRole('link', { name: /\/b\// });
const news = (page: Page) => page.getByRole('status');
/** "3 November 2026", as the page writes a day. */
const today = () =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

test('a short link opens the saved car, options and view in a private window, at the price of that day', async ({
  page,
  browser,
  baseURL,
}) => {
  const [paint, finish] = [extraOf(car, 'paint'), extraOf(car, 'finish')];
  const price = totalOf(car, paint, finish);
  const errors = errorsOf(page);
  await page.goto(`${address}?quality=low&v=side`);
  await standsInDetail(page, { at: 'configure', slug, view: { code: 'side' } }, onLow);
  await option(page, paint).click();
  await option(page, finish).click();
  await viewButton(page, viewOf(car, 'rear')).click();
  await expect(total(page)).toHaveText(`Total ${price}`);

  await save(page).click();

  await expect(saved(page)).toContainText(`Saved on ${today()} at ${price}.`);
  await expect(shortLink(page)).toHaveText(new RegExp(`^${new URL(baseURL!).host}/b/[0-9a-z]{8}$`));
  const link = await shortLink(page).getAttribute('href');
  expect(errors).toEqual([]);

  // A new context shares nothing with the first, as a private window shares nothing with the other windows.
  const privately = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await blurCheaply(privately);
  const copy = await privately.newPage();
  const errorsThere = errorsOf(copy);
  await copy.goto(`${link}?quality=low`);

  await standsInDetail(copy, { at: 'configure', slug, view: { code: 'rear' } }, onLow);
  await expect(copy).toHaveURL(`${address}?quality=low&v=rear&o=${codesOf(car, paint, finish)}`);
  await expect(radio(copy, paint)).toBeChecked();
  await expect(radio(copy, finish)).toBeChecked();
  await expect(news(copy)).toHaveText(`Saved on ${today()}, at the price of that day.`);
  await expect(copy.getByText(`The saved build is open: ${car.name}.`)).toBeAttached(); // for screen readers
  await expect(total(copy)).toHaveText(`Total ${price}`);
  await expect
    .poll(async () => (await showroom(copy))?.colors[slug]?.['Body_Paint'])
    .toBe(coloursOf(paint).paint);
  // With the visitor's first change the prices are those of today again.
  await option(copy, standardOf(car, 'finish')).click();
  await expect(news(copy)).toHaveText('These are the prices of today.');
  await expect(total(copy)).toHaveText(`Total ${totalOf(car, paint)}`);
  expect(errorsThere).toEqual([]);
  await privately.close();
});

test.describe('without the hall', () => {
  // These tests are about the page and the database. Readying the models in software blocks the page for seconds, and
  // its timers with it.
  test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

  test('each car of the hall has builds of its own', async ({ page }) => {
    const paint = anotherOf(car, 'paint');
    const ofTheNext = [anotherOf(next, 'paint'), extraOf(next, 'rims')];
    await page.goto(`${address}?v=side`);
    await option(page, paint).click();
    await save(page).click();
    await expect(shortLink(page)).toBeVisible();
    const link = await shortLink(page).getAttribute('href');

    await page.getByRole('link', { name: 'Next car' }).click();
    await expect(page).toHaveURL(new RegExp(`/cars/${next.slug}/configure`));
    await expect(saved(page)).toHaveText('');
    for (const each of ofTheNext) await option(page, each).click();
    await expect(total(page)).toHaveText(`Total ${totalOf(next, ...ofTheNext)}`);
    await save(page).click();
    await expect(shortLink(page)).toBeVisible();
    await page.goto((await shortLink(page).getAttribute('href'))!);

    await expect(page).toHaveURL(`/cars/${next.slug}/configure?v=side&o=${codesOf(next, ...ofTheNext)}`);
    await expect(total(page)).toHaveText(`Total ${totalOf(next, ...ofTheNext)}`);
    // Read out and typed in capitals, with the full stop of the sentence that it stood in.
    await page.goto(link!.replace(/[0-9a-z]{8}$/, (code) => `${code.toUpperCase()}.`));
    await expect(page).toHaveURL(`${address}?v=side&o=${codesOf(car, paint)}`);
  });

  test('when the first answer gets lost, the next try finds the build in the database', async ({ page }) => {
    const tries: { address: string; build: unknown; status: number }[] = [];
    // The second try waits until the test has read the words about the first one.
    const read = Promise.withResolvers<void>();
    await page.route(saving, async (route) => {
      const request = route.request();
      if (tries.length) {
        await read.promise;
      }
      const response = await route.fetch();
      tries.push({ address: request.url(), build: request.postDataJSON(), status: response.status() });
      await (tries.length === 1 ? route.abort() : route.fulfill({ response }));
    });
    await page.clock.install();
    await page.goto(`${address}?v=side`);

    await save(page).click();
    await expect(saved(page)).toContainText('The API does not answer yet. Trying again.');
    read.resolve();
    await page.clock.runFor(10_000);
    await expect(saved(page)).toContainText(`Saved on ${today()} at ${totalOf(car)}.`);

    // The same id with the same build: created by the first try, and only found by the second.
    expect(tries.map(({ status }) => status)).toEqual([201, 200]);
    expect(tries[1]).toEqual({ ...tries[0], status: 200 });
  });

  test('while the database wakes up the long link works, and then comes the short one', async ({ page, baseURL }) => {
    const paint = extraOf(car, 'paint');
    let awake = false;
    await page.route(saving, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();
    await page.goto(`${address}?v=side`);
    await option(page, paint).click();

    await save(page).click();

    await expect(saved(page)).toContainText('Waking the database, this can take two minutes.');
    const long = saved(page).getByRole('link', { name: 'The long link works now' });
    const build = `${address}?v=side&o=${codesOf(car, paint)}`;
    await expect(long).toHaveAttribute('href', `${baseURL}${build}`);
    // The visitor goes on, and the build that they saved stays as it was.
    await option(page, standardOf(car, 'paint')).click();
    awake = true;
    await page.clock.runFor(10_000);
    await expect(saved(page)).toContainText(`Saved before your changes, at ${totalOf(car, paint)}.`);
    await page.goto((await shortLink(page).getAttribute('href'))!);
    await expect(page).toHaveURL(build);
  });

  // On a phone the card with these words lies on the car, so many close it.
  test('a save goes on when the visitor closes its words, and gives its link by itself', async ({ page }) => {
    let awake = false;
    await page.route(saving, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();
    await page.goto(`${address}?v=side`);
    await save(page).click();
    await expect(saved(page)).toContainText('Waking the database, this can take two minutes.');

    await page.getByRole('button', { name: 'Close' }).click();
    await page.clock.runFor(10_000);

    await expect(saved(page).getByRole('link')).toBeHidden();
    await expect(save(page)).toBeFocused();
    awake = true;
    await page.clock.runFor(10_000);
    await expect(shortLink(page)).toBeVisible();
    await expect(saved(page)).toContainText(`at ${totalOf(car)}.`);
  });

  test('a short link opened while the database sleeps shows the hall, and then the build', async ({
    page,
    request,
  }) => {
    const response = await request.put(`/api/v1/builds/${randomUUID()}`, {
      headers: newVisitor(),
      data: { carSlug: slug, optionCodes: codesOf(car).split('.'), viewCode: 'top' },
    });
    const { shareCode } = await response.json();
    let awake = false;
    await page.route(opening, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();

    await page.goto(`/b/${shareCode}`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Opening a saved build');
    await expect(page.getByText('Waking the database, this can take two minutes.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Cars in the hall' })).toBeVisible();
    expect(await brokenRules(page)).toEqual([]);
    awake = true;
    await page.clock.runFor(10_000);
    await expect(page).toHaveURL(`${address}?v=top&o=${codesOf(car)}`);
    await expect(news(page)).toHaveText(`Saved on ${today()}, at the price of that day.`);
  });

  test('a short link that nobody saved leads to the hall', async ({ page }) => {
    await page.goto('/b/00000000');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('There is no saved build behind this link.');
    await page.getByRole('link', { name: 'hall' }).click();
    await expect(page).toHaveURL('/hall');
  });

  test('without the API the page keeps trying, and its long link opens the same build', async ({ page, context }) => {
    const paint = extraOf(car, 'paint');
    await context.route('**/api/**', (route) => route.abort());
    await page.goto(`${address}?v=side`);
    await option(page, paint).click();

    await save(page).click();

    await expect(saved(page)).toContainText('The API does not answer yet. Trying again.');
    const copy = await context.newPage();
    await copy.goto((await saved(page).getByRole('link').getAttribute('href'))!);
    await expect(radio(copy, paint)).toBeChecked();
    await expect(total(copy)).toHaveText(`Total ${totalOf(car, paint)}`);
  });

  test('the eleventh save within a minute waits for its turn, and says so', async ({ page, request }) => {
    const visitor = newVisitor();
    await page.setExtraHTTPHeaders(visitor);
    await page.goto(`${address}?v=side`);
    await expect(save(page)).toBeVisible();
    // Ten times the same build: each counts, and the database holds it once. All at the same time and just before
    // the eleventh, so that they fall into one minute on a busy computer too.
    const build = `/api/v1/builds/${randomUUID()}`;
    const data = { carSlug: slug, optionCodes: codesOf(car).split('.'), viewCode: 'front' };
    const ten = Array.from({ length: 10 }, () => request.put(build, { headers: visitor, data }));
    expect((await Promise.all(ten)).map((answer) => answer.ok())).toEqual(Array<boolean>(10).fill(true));

    await save(page).click();

    await expect(saved(page)).toContainText('Ten saves a minute is the limit. This one follows in a minute.');
    await expect(saved(page).getByRole('link', { name: 'The long link works now' })).toBeVisible();
  });
});
