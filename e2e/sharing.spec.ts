import { randomInt, randomUUID } from 'node:crypto';
import { APIRequestContext, expect } from '@playwright/test';
import { anotherOf, cars, codesOf, coloursOf, extraOf, onLow, standardOf, totalOf, viewOf } from './catalogue';
import {
  asleep,
  blurCheaply,
  brokenRules,
  errorsOf,
  makeShortLink,
  option,
  radio,
  share,
  sharedCar,
  sharing,
  short,
  shortLink,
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

/** Saves the car as it comes, seen from above, as somebody else would. */
async function saveFor(request: APIRequestContext): Promise<string> {
  const response = await request.put(`/api/v1/builds/${randomUUID()}`, {
    headers: newVisitor(),
    data: { carSlug: slug, optionCodes: codesOf(car).split('.'), viewCode: 'top' },
  });
  return (await response.json()).shareCode;
}

const onItsWay = 'The short link is on its way. That can take two minutes. You may close this: it will be here.';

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

  await makeShortLink(page);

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
  await expect(sharedCar(copy)).toContainText('This car was made for you. Change it as you like');
  await expect(total(copy)).toHaveText(`Total ${price}`);
  await expect
    .poll(async () => (await showroom(copy))?.colors[slug]?.['Body_Paint'])
    .toBe(coloursOf(paint).paint);
  await option(copy, standardOf(car, 'finish')).click();
  await expect(total(copy)).toHaveText(`Total ${totalOf(car, paint)}`);
  await expect(sharedCar(copy).getByRole('status')).toHaveText('');
  expect(errorsThere).toEqual([]);
  await privately.close();
});

test.describe('without the hall', () => {
  // These tests are about the page and the database. Readying the models in software blocks the page for seconds, and
  // its timers with it.
  test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

  test('each car of the hall has short links of its own', async ({ page }) => {
    const paint = anotherOf(car, 'paint');
    const ofTheNext = [anotherOf(next, 'paint'), extraOf(next, 'rims')];
    await page.goto(`${address}?v=side`);
    await option(page, paint).click();
    await makeShortLink(page);
    await expect(shortLink(page)).toBeVisible();
    const link = await shortLink(page).getAttribute('href');
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: 'Next car' }).click();
    await expect(page).toHaveURL(new RegExp(`/cars/${next.slug}/configure`));
    for (const each of ofTheNext) await option(page, each).click();
    await expect(total(page)).toHaveText(`Total ${totalOf(next, ...ofTheNext)}`);
    await makeShortLink(page);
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

    await makeShortLink(page);
    await expect(short(page)).toContainText('The database does not answer yet. Trying again.');
    read.resolve();
    await page.clock.runFor(10_000);
    await expect(shortLink(page)).toBeVisible();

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

    await makeShortLink(page);

    await expect(short(page)).toContainText(onItsWay);
    const build = `${address}?v=side&o=${codesOf(car, paint)}`;
    await expect(sharing(page).locator('.address')).toHaveAttribute('href', `${baseURL}${build}`);
    // The visitor goes on, and the car that they wanted the link for stays as it was.
    await page.keyboard.press('Escape');
    await option(page, standardOf(car, 'paint')).click();
    awake = true;
    await page.clock.runFor(10_000);
    await expect(share(page)).toHaveAccessibleName('Share, the short link is here');
    await share(page).click();
    await expect(short(page)).toContainText('Make a short link');
    const made = sharing(page).getByRole('listitem').filter({ hasText: totalOf(car, paint) });
    await made.getByRole('link', { name: car.name }).click();
    await expect(page).toHaveURL(build);

    // Back shows the car as they had it before the link, and Forward the one of the link again.
    await page.goBack();
    await expect(page).toHaveURL(`${address}?v=side&o=${codesOf(car)}`);
    await expect(radio(page, standardOf(car, 'paint'))).toBeChecked();
    await page.goForward();
    await expect(page).toHaveURL(build);
    await expect(radio(page, paint)).toBeChecked();
  });

  // On a phone the panel hides the options, so many close it.
  test('a short link comes also when the visitor has closed the panel, and the button says so', async ({ page }) => {
    let awake = false;
    await page.route(saving, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();
    await page.goto(`${address}?v=side`);
    await makeShortLink(page);
    await expect(short(page)).toContainText(onItsWay);

    await sharing(page).getByRole('button', { name: 'Close' }).click();
    await page.clock.runFor(10_000);

    await expect(share(page)).toHaveAccessibleName('Share');
    await expect(share(page)).toBeFocused();
    awake = true;
    await page.clock.runFor(10_000);
    await expect(share(page)).toHaveAccessibleName('Share, the short link is here');
    await share(page).click();
    await expect(shortLink(page)).toBeVisible();
    await expect(share(page)).toHaveAccessibleName('Share');
  });

  test('a short link says what is coming while the database sleeps, and then the car opens by itself', async ({
    page,
    request,
  }) => {
    const shareCode = await saveFor(request);
    let awake = false;
    await page.route(opening, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();

    await page.goto(`/b/${shareCode}`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Somebody made a car for you');
    await expect(page.getByText('It is stored in a database that sleeps')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Look around the hall meanwhile' })).toBeVisible();
    expect(await brokenRules(page)).toEqual([]);
    awake = true;
    await page.clock.runFor(10_000);
    await expect(page).toHaveURL(`${address}?v=top&o=${codesOf(car)}`);
  });

  test('the car behind a short link also comes while the visitor looks around, and waits for a click', async ({
    page,
    request,
  }) => {
    const shareCode = await saveFor(request);
    let awake = false;
    await page.route(opening, (route) => (awake ? route.continue() : route.fulfill(asleep)));
    await page.clock.install();
    await page.goto(`/b/${shareCode}`);

    await page.getByRole('link', { name: 'Look around the hall meanwhile' }).click();

    await expect(page).toHaveURL('/hall');
    const says = sharedCar(page).getByRole('status');
    await expect(says).toHaveText('The car that was made for you is on its way.');
    awake = true;
    await page.clock.runFor(10_000);
    await expect(says).toHaveText('The car that was made for you is here.');
    await expect(page).toHaveURL('/hall');
    expect(await brokenRules(page)).toEqual([]);
    await sharedCar(page).getByRole('button', { name: 'Open it' }).click();
    await expect(page).toHaveURL(`${address}?v=top&o=${codesOf(car)}`);
    await expect(says).toHaveText('This car was made for you. Change it as you like: the link keeps the original.');
    // The button that led here is gone, and the focus is on the heading of the car.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('a short link that nobody has made leads to the hall', async ({ page }) => {
    await page.goto('/b/00000000');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('There is no car behind this link');
    await page.getByRole('link', { name: 'Go to the hall' }).click();
    await expect(page).toHaveURL('/hall');
    // They have read it, so nothing says it once more.
    await expect(sharedCar(page).getByRole('status')).toHaveText('');
  });

  test('without the API the page keeps trying, and its long link opens the same build', async ({ page, context }) => {
    const paint = extraOf(car, 'paint');
    await context.route('**/api/**', (route) => route.abort());
    await page.goto(`${address}?v=side`);
    await option(page, paint).click();

    await makeShortLink(page);

    await expect(short(page)).toContainText('The database does not answer yet. Trying again.');
    const copy = await context.newPage();
    await copy.goto((await sharing(page).locator('.address').getAttribute('href'))!);
    await expect(radio(copy, paint)).toBeChecked();
    await expect(total(copy)).toHaveText(`Total ${totalOf(car, paint)}`);
  });

  test('the eleventh short link within a minute waits for its turn, and says so', async ({ page, request }) => {
    const visitor = newVisitor();
    await page.setExtraHTTPHeaders(visitor);
    await page.goto(`${address}?v=side`);
    await expect(share(page)).toBeVisible();
    // Ten times the same build: each counts, and the database holds it once. All at the same time and just before
    // the eleventh, so that they fall into one minute on a busy computer too.
    const build = `/api/v1/builds/${randomUUID()}`;
    const data = { carSlug: slug, optionCodes: codesOf(car).split('.'), viewCode: 'front' };
    const ten = Array.from({ length: 10 }, () => request.put(build, { headers: visitor, data }));
    expect((await Promise.all(ten)).map((answer) => answer.ok())).toEqual(Array<boolean>(10).fill(true));

    await makeShortLink(page);

    await expect(short(page)).toContainText('Ten short links a minute is the limit. This one follows in a minute.');
    await expect(sharing(page).getByText('It works at once')).toBeVisible();
  });
});
