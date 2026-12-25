import { BrowserContext, expect, Page } from '@playwright/test';
import { anotherOf, Car, cars, modelsAt, standardOf } from './catalogue';
import { option, save, saved, standsAt, standsInDetail, test } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium finds names below localhost by itself.');

const [car, next] = cars;

/**
 * The page tells the Worker nothing at localhost, and nothing from a browser that a program steers
 * (web/src/app/core/notes.ts). So no other test ever sends a note. These here open the page under a name below
 * localhost, which leads to this computer too, and take back what the browser says about the program.
 */
const visited = (site = '') => site.replace('//localhost', '//visited.localhost');
const likeAVisitor = (context: BrowserContext) =>
  context.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));

/** The notes that go out from now on, in their order, and what the Worker answers to them. */
function listen(page: Page) {
  const notes: object[] = [];
  const answers: Promise<number | undefined>[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/note') {
      notes.push(request.postDataJSON());
      answers.push(request.response().then((response) => response?.status()));
    }
  });
  return { notes, answers: () => Promise.all(answers) };
}

/** Waits until the browser has done what it put off until it has nothing else to do. A note is part of that. */
const idle = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestIdleCallback(() => done())));

/** Answers every save itself, so that nothing gets into the database. */
const storesNothing = (page: Page) =>
  page.route('**/api/v1/builds/*', (route) => {
    const { carSlug, viewCode } = route.request().postDataJSON();
    const build = { shareCode: '7kq2m9xt', carSlug, viewCode, lines: [], basePrice: 60_000, totalPrice: 60_000 };
    const json = { ...build, savedAtUtc: '2026-11-03T11:30:00Z' };
    return route.fulfill({ status: 201, headers: { 'X-Api-Commit': 'd5b1c86' }, json });
  });

test('the Worker hears of each step of a visit once, and only what may be counted', async ({
  page,
  context,
  baseURL,
}) => {
  const { notes, answers } = listen(page);
  await likeAVisitor(context);
  await storesNothing(page);

  await page.goto(`${visited(baseURL)}/cars/${car.slug}?quality=low`);
  await standsAt(page, { at: 'car', slug: car.slug });
  await expect.poll(() => notes).toHaveLength(1);
  await page.getByRole('link', { name: 'Configure' }).click();
  const chooseAndSave = async (shown: Car, position: number) => {
    await standsInDetail(page, { at: 'configure', slug: shown.slug }, modelsAt(position));
    await option(page, anotherOf(shown, 'paint')).click();
    await option(page, standardOf(shown, 'paint')).click();
    await save(page).click();
    await expect(saved(page)).toContainText('Saved on 3 November 2026');
  };
  await chooseAndSave(car, 1);
  // Everything a second time, at another car.
  await page.getByRole('link', { name: 'Next car' }).click();
  await chooseAndSave(next, 2);
  await idle(page);

  const seconds = expect.any(Number);
  expect(notes).toEqual([
    { kind: 'shown', filesAfter: seconds, shownAfter: seconds, place: 'car', level: 'low', before: false },
    { kind: 'configure' },
    { kind: 'chosen' },
    { kind: 'saved' },
  ]);
  expect(await answers()).toEqual([204, 204, 204, 204]);
});

test('without its first picture a visit does not count, and the Worker hears only why', async ({
  page,
  context,
  baseURL,
}) => {
  const { notes, answers } = listen(page);
  await likeAVisitor(context);
  await page.route('**/models/hall/**', (route) => route.abort());

  await page.goto(`${visited(baseURL)}/cars/${car.slug}?quality=low`);
  await expect(page.getByRole('alert')).toContainText('The hall did not load.');
  await page.getByRole('link', { name: 'Configure' }).click();
  await option(page, anotherOf(car, 'paint')).click();
  await idle(page);

  expect(notes).toEqual([
    { kind: 'failed', failure: 'model', detail: expect.stringMatching(/^hall\/v\d+\/\S+: TypeError: /) },
  ]);
  expect(await answers()).toEqual([204]);
});

test('a page at localhost tells nothing, and neither does a browser that a program steers', async ({
  browser,
  baseURL,
}) => {
  /** What a visit tells when the cars do not come. On a page of words that takes no hall. */
  const notesFrom = async (site: string, steered: boolean) => {
    const context = await browser.newContext();
    if (!steered) await likeAVisitor(context);
    const page = await context.newPage();
    const { notes } = listen(page);
    await page.route('**/catalogue/catalogue.json', (route) => route.abort());
    await page.goto(`${site}/credits`);
    await expect(page.getByRole('alert')).toBeVisible();
    await idle(page);
    await context.close();
    return notes;
  };

  expect(await notesFrom(visited(baseURL), false)).toMatchObject([{ kind: 'failed', failure: 'catalogue' }]);
  expect(await notesFrom(baseURL!, false)).toEqual([]);
  expect(await notesFrom(visited(baseURL), true)).toEqual([]);
});
