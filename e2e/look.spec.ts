import { expect, Locator, Page } from '@playwright/test';
import { anotherOf, cars, codesOf, extraOf, groupOf, money, optionsOf, standardOf, totalOf } from './catalogue';
import {
  asleep,
  fades,
  makeShortLink,
  misplaced,
  option,
  paintByName,
  share,
  sharing,
  short,
  shortLink,
  tab,
  test,
  toggle,
  viewButton,
  withoutModels,
} from './showroom';

/**
 * The rules of the page's look (docs/page.md). They are checked in a browser, because only a browser works
 * out sizes, places and colours. None of them needs the hall, so its models are kept away, and the tests are quick
 * without a graphics card too.
 */
test.beforeEach(async ({ page }) => {
  await withoutModels(page);
  await saves(page, 'saved');
});

const [first, second] = cars;
const car = `/cars/${first.slug}`;
/** The longest code of its options, for the longest words that the page can show. */
const longestCode = first.optionGroups
  .flatMap(({ options }) => options.map(({ code }) => code))
  .reduce((one, other) => (other.length > one.length ? other : one));
/** The page of a short link waits for its car, because in these tests nobody answers. */
const madeForYou = '/b/7kq2m9xt';
/** The street comes first: whoever has been in the hall starts there the next time. */
const pages = [
  ...['/', '/hall', car, `${car}/configure`, madeForYou, '/about', '/about/rows', '/credits', '/cars/nothing'],
];
/** What a browser leaves the page on a small laptop, and on an iPhone 14 held upright. */
const laptop = { width: 1366, height: 650 };
const phone = { width: 390, height: 664 };

const white = 'rgb(236, 238, 241)';
const orange = 'rgb(255, 122, 61)';

/** Opens a page and waits for its heading and its typeface. */
async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

const turnButton = (page: Page) => page.getByRole('button', { name: 'Turn and zoom', exact: true });
/**
 * All that can lie on the picture of a car: the buttons that turn it, and with its options the line about a choice that
 * does not show. On other pages it does nothing.
 */
async function fillThePicture(page: Page, address: string): Promise<void> {
  if (!address.startsWith(car) && address !== '/about/rows') return;
  await turnButton(page).click();
  if (address.startsWith(`${car}/configure`)) {
    // On an upright phone they have a tab of their own, which shows the car as it stands.
    const light = tab(page, 'Light');
    if (await light.isVisible()) await light.click();
    await toggle(page, groupOf(first, 'taillights')).click();
    await expect(page.locator('app-car-views .line')).toBeVisible();
  }
}

/** Opens a page with all that it can show: the options with "Share" over them, and in it the short link. */
async function openWhole(page: Page, address: string): Promise<void> {
  await open(page, address);
  await fillThePicture(page, address);
  if (address.endsWith('/configure')) {
    await makeShortLink(page);
    await expect(shortLink(page)).toBeVisible();
  }
}

/**
 * What the API says to "Make a short link" from now on. The answers are made up, so that these tests put nothing into
 * the database and use up none of the ten saves a minute.
 */
async function saves(page: Page, answer: 'saved' | 'refused'): Promise<void> {
  const builds = '**/api/v1/builds/**';
  const { slug, card, views } = first;
  await page.unroute(builds);
  await page.route(builds, async (route) => {
    if (route.request().method() !== 'PUT') {
      return; // no answer to a short link
    }
    await (answer === 'saved'
      ? route.fulfill({
          status: 201,
          headers: { 'X-Api-Commit': 'd5b1c86' },
          json: {
            // Another one than that of the page that waits: a link of its own opens at once.
            shareCode: 'h4v9n3cw',
            carSlug: slug,
            viewCode: views[0].code,
            lines: [],
            basePrice: card.basePrice,
            totalPrice: card.basePrice,
            savedAtUtc: '2026-11-03T11:30:00Z',
          },
        })
      : route.fulfill({
          status: 400,
          contentType: 'application/problem+json',
          // The longest words that this line can show.
          json: { errors: { optionCodes: [`The ${card.model} does not offer the option '${longestCode}'.`] } },
        }));
  });
}

test.describe('the type', () => {
  /** Every text that a visitor can see, with its size and typeface. */
  const texts = (page: Page) =>
    page.evaluate(() => {
      const found: { words: string; size: number; typeface: string }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const words = walker.currentNode.textContent?.trim();
        const element = walker.currentNode.parentElement;
        if (words && element?.checkVisibility() && !element.closest('.for-screen-readers')) {
          const { fontSize, fontFamily } = getComputedStyle(element);
          found.push({ words, size: parseFloat(fontSize), typeface: fontFamily.split(',')[0].replaceAll('"', '') });
        }
      }
      return found;
    });

  for (const [name, viewport] of Object.entries({ laptop, phone })) {
    test(`is that of the light walls and never smaller than 12 px, on a ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const address of pages) {
        await openWhole(page, address);

        const seen = await texts(page);

        expect(seen.length, address).toBeGreaterThan(3);
        expect(seen.filter(({ size }) => size < 12), address).toEqual([]);
        expect([...new Set(seen.map(({ typeface }) => typeface))], address).toEqual(['Mona Sans Variable']);
        const loaded = () => page.evaluate(() => document.fonts.check("14px 'Mona Sans Variable'"));
        expect(await loaded(), address).toBe(true);
      }
    });
  }

  test('is wide in the name of a car, its figures and the total', async ({ page }) => {
    await open(page, car);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-stretch', '125%');
    await expect(page.locator('.figures dd').first()).toHaveCSS('font-stretch', '112%');
    await expect(page.locator('.total strong')).toHaveCSS('font-stretch', '125%');
  });

  // A page without the hall has no picture, and its title takes that place. The title is smaller on the pages that have
  // pictures: how the hall works, and what does not exist.
  test('is wide and large in the title of a page without the hall, which stays whole on a small phone', async ({
    page,
  }) => {
    const sizes = [{ ...laptop, least: 90 }, { ...phone, least: 44 }, { width: 320, height: 568, least: 36 }];
    for (const address of ['/about', '/credits', '/garage', '/cars/nothing']) {
      for (const { least: large, ...viewport } of sizes) {
        const least = /about|garage|nothing/.test(address) ? 26 : large;
        await page.setViewportSize(viewport);
        await open(page, address);

        const title = page.getByRole('heading', { level: 1 });
        await expect(title).toHaveCSS('font-stretch', '125%');
        const { size, right } = await title.evaluate((element) => {
          const letters = document.createRange();
          letters.selectNodeContents(element);
          const { fontSize } = getComputedStyle(element);
          return { size: parseFloat(fontSize), right: letters.getBoundingClientRect().right };
        });
        const where = `${address} at ${viewport.width} px`;
        expect(size, where).toBeGreaterThanOrEqual(least);
        // The frame of the page keeps at least 24 px free at its edges.
        expect(right, where).toBeLessThanOrEqual(viewport.width - 24);
      }
    }
  });
});

test.describe('the places', () => {
  /** The catalogue stays on its way until the function that comes back is called. */
  const holdTheCatalogue = async (page: Page) => {
    let letItGo!: () => void;
    const held = new Promise<void>((resolve) => (letItGo = resolve));
    await page.route('**/catalogue/catalogue.json', async (route) => {
      await held;
      await route.continue();
    });
    return async () => {
      const come = page.waitForResponse('**/catalogue/catalogue.json');
      letItGo();
      await come;
      await page.unroute('**/catalogue/catalogue.json');
    };
  };

  test('the frame has its place from the first moment on, while the page still waits for the catalogue', async ({
    page,
  }) => {
    const moved: string[] = [];
    for (const viewport of [laptop, phone]) {
      await page.setViewportSize(viewport);
      for (const address of ['/', '/hall', car, `${car}/configure`, madeForYou]) {
        const letTheCatalogueCome = await holdTheCatalogue(page);
        const frame = async () => {
          await page.evaluate(() => document.fonts.ready);
          // Two pictures later the page shows whatever has just come.
          await page.evaluate(() => new Promise((shown) => requestAnimationFrame(() => requestAnimationFrame(shown))));
          const footer = (await page.locator('app-root > footer').boundingBox())!;
          return { ...footer, strip: await page.locator('.light-strip').isVisible() };
        };
        await page.goto(address);
        const first = address === madeForYou ? page.locator('#made-for-you') : page.getByRole('progressbar');
        await expect(first, address).toBeVisible();
        const early = await frame();

        await letTheCatalogueCome();
        await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
        const late = await frame();
        if (JSON.stringify(late) !== JSON.stringify(early)) {
          moved.push(`${address} at ${viewport.width} px: ${JSON.stringify(early)} to ${JSON.stringify(late)}`);
        }
      }
    }
    expect(moved).toEqual([]);
  });

  test('the models of the Credits page push nothing out of sight when they come', async ({ page }) => {
    const footer = page.locator('app-root > footer');
    for (const viewport of [laptop, phone]) {
      await page.setViewportSize(viewport);
      const letTheCatalogueCome = await holdTheCatalogue(page);
      await page.goto('/credits');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(footer).not.toBeInViewport();

      await letTheCatalogueCome();
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(footer).not.toBeInViewport();
    }
  });

  test('the cars on the page for an unknown address push nothing away when they come', async ({ page }) => {
    const title = page.getByRole('heading', { level: 1 });
    for (const viewport of [laptop, phone]) {
      await page.setViewportSize(viewport);
      const letTheCatalogueCome = await holdTheCatalogue(page);
      await page.goto('/garage');
      await page.evaluate(() => document.fonts.ready);
      const early = await title.boundingBox();
      await expect(page.getByRole('link', { name: 'Go to the hall' })).toHaveCount(0);
      await expect(page.locator('app-root > footer')).not.toBeInViewport();

      await letTheCatalogueCome();
      await expect(page.getByRole('link', { name: 'Go to the hall' })).toBeVisible();
      expect((await title.boundingBox())!.y).toBe(early!.y);
    }
  });

  // On the page "How it works" the paints come with the catalogue, and what a colour was before comes with a choice.
  test('the paints of a car and their rows move nothing when they come, and when a visitor picks one', async ({
    page,
  }) => {
    const moved: string[] = [];
    const places = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('main h2, .picture, main .quiet, app-root > footer')].map((part) =>
          Math.round(part.getBoundingClientRect().top + scrollY),
        ),
      );
    for (const [width, height] of [
      ...[[195, 332], [240, 426], [280, 653]], // two phones zoomed in, and one that is folded
      ...[[320, 568], [360, 640], [390, 664], [430, 932]], // phones held upright
      ...[[640, 360], [844, 390], [683, 384]], // on their side, and a laptop at a zoom of 200%
      ...[[768, 954], [1024, 700], [1280, 650], [1366, 650], [1600, 800], [1920, 950]],
    ]) {
      await page.setViewportSize({ width, height });
      const letTheCatalogueCome = await holdTheCatalogue(page);
      await open(page, '/about');
      const early = `${await places()}`;

      await letTheCatalogueCome();
      const paints = page.getByRole('radio');
      await expect(paints).toHaveCount(optionsOf(first, 'paint').length);
      if (`${await places()}` !== early) moved.push(`${width} × ${height}, when they come`);
      for (const paint of optionsOf(first, 'paint').reverse()) {
        await paintByName(page, paint).click();
        if (`${await places()}` !== early) moved.push(`${width} × ${height}, ${paint.label}`);
      }
    }
    expect(moved).toEqual([]);
  });

  test('the page "How it works" says above its picture when the cars do not come, and leaves their rows out', async ({
    page,
  }) => {
    await page.route('**/catalogue/catalogue.json', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/about');
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeInViewport({ ratio: 1 });

    const { y, height } = (await again.boundingBox())!;
    expect((await page.locator('.band').boundingBox())!.y).toBeGreaterThan(y + height);
    await expect(page.locator('.picture')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Measured, not guessed' })).toBeVisible();
  });

  test('that the cars did not load stands above a page to read, in line with its heading', async ({ page }) => {
    await page.route('**/catalogue/catalogue.json', (route) => route.fulfill({ status: 500, body: '' }));
    for (const address of ['/about', '/about/rows', '/credits']) {
      await page.goto(address);
      const words = page.getByRole('alert');
      await expect(words).toContainText('The cars did not load.');
      const [above, heading] = [(await words.boundingBox())!, (await page.locator('h1').boundingBox())!];
      // The large letters of a title begin a little further left.
      expect(Math.abs(above.x - heading.x), address).toBeLessThan(6);
      expect(heading.y - above.y - above.height, address).toBeGreaterThan(16);
    }
  });

  test('the Credits page ends below its words when the models do not come', async ({ page }) => {
    await page.route('**/catalogue/catalogue.json', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/credits');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    expect((await page.locator('app-credits ul').boundingBox())!.height).toBe(0);
  });

  test.use({ viewport: laptop });

  test('the other tab of a car leaves its tabs, its views and its price where they are', async ({ page }) => {
    const parts = ['.panel', '.panel .tabs', 'app-picture-floor', 'app-car-foot', '.total strong'];
    const places = () => Promise.all(parts.map((part) => page.locator(part).boundingBox()));
    for (const [other, viewport] of [
      ['Options', laptop],
      ['Options', { width: 768, height: 954 }],
      ['Paint', phone],
    ] as const) {
      await page.setViewportSize(viewport);
      await open(page, car);
      const before = await places();

      await tab(page, other).click();
      await expect(page.getByRole('heading', { level: 1, name: `Configure the ${first.name}` })).toBeAttached();

      expect(await places(), `${viewport.width} px wide`).toEqual(before);
    }
  });

  test('what lies on the picture of a car covers neither its views nor the car, on every screen', async ({ page }) => {
    await page.setViewportSize(phone);
    await open(page, `${car}/configure`);
    await fillThePicture(page, `${car}/configure`);
    const phones = [[320, 568], [390, 664], [430, 932], [568, 320], [667, 331], [750, 331]];
    for (const [width, height] of [
      ...phones,
      ...[[768, 954], [1024, 700], [1366, 650], [1920, 1080]],
      ...[[180, 320], [240, 426], [320, 256], [640, 360], [683, 384]], // enlarged
    ]) {
      const size = `${width} × ${height}`;
      await page.setViewportSize({ width, height });
      const parts = {
        bar: 'app-top-bar header',
        line: 'app-car-views .line',
        'buttons that turn it': 'app-turn-pad [role=group]',
        views: 'app-car-views [aria-label=Views]',
        'button beside them': 'app-car-views .turn',
        panel: '.panel',
      };
      expect(await misplaced(page, parts, true), size).toEqual([]);
      // On a phone the car stands between them, where a line on top of the buttons would hide it.
      const [line, buttons] = await Promise.all(
        [parts.line, parts['buttons that turn it']].map((part) => page.locator(part).boundingBox()),
      );
      if (width >= 320 && width < 768) expect(buttons!.y - line!.y - line!.height, size).toBeGreaterThan(30);
      // The button beside the views takes some of their room. On a phone each stays as wide as the tip of a finger, and
      // everywhere as wide as WCAG 2.5.8 asks for.
      const views = await page
        .locator(`${parts.views} button`)
        .evaluateAll((all) => all.map((view) => view.getBoundingClientRect().width).filter((wide) => wide > 0));
      const least = phones.some((phone) => `${phone}` === `${[width, height]}`) ? 43.5 : 24;
      expect(Math.min(...views), size).toBeGreaterThanOrEqual(least);
    }
  });

  // Where the picture is small the line goes up to its edge, and the place there can be taken.
  test('the line about a choice that does not show lies on nothing that stands there already', async ({ page }) => {
    const found: string[] = [];
    const look = async (name: string, selector: string) => {
      await expect(page.locator(selector)).toBeVisible();
      await fillThePicture(page, `${car}/configure`);
      for (const [width, height] of [[390, 664], [320, 568], [568, 320], [750, 331], [683, 384], [1366, 650]]) {
        await page.setViewportSize({ width, height });
        const parts = {
          [name]: selector,
          'the loading bar': 'app-loading-screen',
          'the line': 'app-car-views .line',
          'the buttons that turn it': 'app-turn-pad [role=group]',
          'the views': 'app-car-views [aria-label=Views]',
        };
        const wrong = await misplaced(page, parts, true);
        found.push(...wrong.map((words) => `${width} × ${height}: ${words}`));
      }
      await page.setViewportSize(phone);
    };

    await page.route('**/models/**', () => undefined);
    await page.setViewportSize(phone);
    await open(page, `${car}/configure`);
    await look('the bar on top', 'app-top-bar header');

    await open(page, madeForYou);
    await page.getByRole('link', { name: 'Look around the hall meanwhile' }).click();
    await page.locator('[popovertarget=cars]').click();
    await page.locator(`#cars a[href^="${car}"]`).click();
    await look('the line about a shared car', 'app-shared-car-line .box');

    await page.route(`**/models/${first.slug}/**`, (route) => route.abort());
    await open(page, `${car}/configure`);
    await look('the notice', 'app-showroom-canvas .notice');

    expect(found).toEqual([]);
  });

  test('the page of a car needs no scrolling, also in a low window', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 600 });
    await open(page, car);

    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(600);
  });

  test('a short link that waits has its words in the middle, and nothing moves when they change', async ({ page }) => {
    let answer = () => {};
    await page.route('**/api/v1/builds/by-code/*', async (route) => {
      await new Promise<void>((resolve) => (answer = resolve));
      await route.fulfill(asleep);
    });
    // Two seconds without an answer, and the page changes these words by itself. A slow computer may look later than
    // that, so the page writes down in each frame where things stand.
    await page.addInitScript(() => {
      const places = new Map<string, number[]>();
      const look = () => {
        const words = document.querySelector('app-saved-build p')?.textContent?.trim();
        if (words) {
          const things = [...document.querySelectorAll('app-saved-build :is(h1, .ways)')];
          places.set(words, things.map((each) => Math.round(each.getBoundingClientRect().top)));
        }
        requestAnimationFrame(look);
      };
      look();
      Object.assign(window, { __places: () => [...places] });
    });
    const parts = { 'The box': 'app-saved-build section', 'the bar': 'app-top-bar header', 'the last line': '.line' };
    for (const [width, height] of [[1366, 650], [390, 664], [768, 1024], [320, 568], [750, 331]]) {
      const size = `${width} × ${height}`;
      await page.setViewportSize({ width, height });
      await open(page, madeForYou);
      expect(await misplaced(page, parts, height <= 512), size).toEqual([]);

      answer();

      await expect(page.getByText('It is stored in a database that sleeps')).toBeVisible();
      const places = await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        return (window as unknown as { __places: () => [words: string, tops: number[]][] }).__places();
      });
      const [fetching, sleeps] = ['Fetching it now.', 'It is stored in a database that sleeps'].map((begin) =>
        places.find(([words]) => words.startsWith(begin)),
      );
      expect(fetching?.[1], size).toHaveLength(2);
      if (height > 512) expect(sleeps?.[1], size).toEqual(fetching?.[1]);
    }
  });

  // The line below the total changes with a choice, and a car that somebody has saved has the longest one. A further row
  // of it would push the options up, away from the mouse that aims at one, and "Reset" comes with the first choice.
  test('the panel keeps its places, whatever the line below the price says', async ({ page }) => {
    const sizes = {
      laptop,
      'a low window': { width: 1280, height: 620 },
      'an iPad held upright': { width: 768, height: 954 },
      phone,
      'a small phone': { width: 344, height: 700 },
      'the smallest phone': { width: 320, height: 568 },
      'a phone on its side': { width: 750, height: 331 },
    };
    const [paint, free] = [extraOf(first, 'paint'), groupOf(first, 'headlights')];
    const places: Record<string, Record<string, unknown>> = {};
    const says = async (words: string) => {
      await expect(page.locator('.sum')).toHaveText(words);
      for (const [size, viewport] of Object.entries(sizes)) {
        await page.setViewportSize(viewport);
        const [list, foot] = [page.locator('.panel .inside'), page.locator('app-car-foot')];
        places[size] = { ...places[size], [words]: [await list.boundingBox(), await foot.boundingBox()] };
      }
      await page.setViewportSize(laptop);
    };
    const base = first.card.basePrice;

    await open(page, `${car}/configure`);
    await says('All standard, nothing extra');
    await toggle(page, free).click();
    await says('Your options cost nothing extra');
    await option(page, paint).click();
    await says(`${money(base)} + ${money(paint.price)} options`);
    // Somebody has saved it when it cost less than today.
    await page.route('**/api/v1/builds/by-code/*', (route) =>
      route.fulfill({
        headers: { 'X-Api-Commit': 'd5b1c86' },
        json: {
          shareCode: '7kq2m9xt',
          carSlug: first.slug,
          viewCode: first.views[0].code,
          lines: codesOf(first, paint)
            .split('.')
            .map((optionCode) => ({ groupCode: '', label: '', optionCode, price: 0 })),
          basePrice: base - 1000,
          totalPrice: base - 1000,
          savedAtUtc: '2026-11-30T11:30:00Z',
        },
      }),
    );
    await page.goto(madeForYou);
    await says(`Price of 30 Nov 2026. Today ${totalOf(first, paint)}.`);

    for (const [size, found] of Object.entries(places)) {
      const [asItComes] = Object.values(found);
      expect(found, size).toEqual(Object.fromEntries(Object.keys(found).map((words) => [words, asItComes])));
    }

    // "30 May" is wider than "30 Nov", and each system draws the letters a little wider or narrower.
    for (const [size, viewport] of Object.entries(sizes)) {
      await page.setViewportSize(viewport);
      const tooLong = await page.locator('.sum').evaluate((line) => {
        const words = line.textContent!;
        const foot = line.closest('app-car-foot')!;
        const height = foot.clientHeight;
        const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').filter((month) => {
          line.textContent = words.replace('Nov', month);
          return foot.clientHeight !== height;
        });
        line.textContent = words;
        return months;
      });
      expect(tooLong, size).toEqual([]);
    }
  });

  // A click gives the option the focus as well, and the browser may scroll what gets the focus clear of the edges of
  // the list. Then another option lies under the mouse, and a double-click chooses that one too.
  // Beside the picture the list scrolls. On a phone on its side the whole page does.
  for (const [press, { scrolls, ...device }] of Object.entries({
    'a click in a low window': { scrolls: '.panel .inside', viewport: { width: 1366, height: 520 } },
    'a tap on a phone on its side': {
      scrolls: 'html',
      viewport: { width: 750, height: 331 },
      hasTouch: true,
      isMobile: true,
    },
  })) {
    test.describe(press, () => {
      test.use(device);

      test('on an option leaves the list where it is', async ({ page, hasTouch }) => {
        await open(page, `${car}/configure`);
        const over = await page.locator(scrolls).evaluate((list) => list.scrollHeight - list.clientHeight);
        expect(over).toBeGreaterThan(40);

        const moved: string[] = [];
        for (const option of await page.locator('.panel .inside label').all()) {
          for (const edge of ['top', 'bottom'] as const) {
            // The option lies whole at an edge of the list, and nothing has the focus.
            const before = await option.evaluate(
              (element, [edge, scrolls]) => {
                (document.activeElement as HTMLElement).blur();
                const list = document.querySelector(scrolls)!;
                const { top, bottom } = scrolls === 'html' ? new DOMRect(0, 0, 0, innerHeight) : list.getBoundingClientRect();
                list.scrollTop += element.getBoundingClientRect()[edge] - { top, bottom }[edge];
                return list.scrollTop;
              },
              [edge, scrolls] as const,
            );
            const box = (await option.boundingBox())!;
            const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
            await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
            await expect(option.getByRole('radio')).toBeChecked();
            const after = await page.locator(scrolls).evaluate((list) => list.scrollTop);
            if (after !== before) {
              const name = (await option.textContent())!.replace(/\s+/g, ' ').trim();
              moved.push(`"${name}" at the ${edge}, by ${after - before} px`);
            }
          }
        }

        expect(moved).toEqual([]);
      });
    });
  }

  // Where the hall would be, the page says that it did not load, and offers to try again. While it loads, the bar with
  // how much has come stands there, which is less high.
  test('on the street nothing lies on anything else or leaves the window, on every screen', async ({ page }) => {
    await open(page, '/');
    const again = page.getByRole('button', { name: 'Try again' });
    for (const [width, height] of [
      ...[[320, 568], [344, 700], [360, 640], [375, 548], [390, 664], [430, 932]], // phones held upright
      ...[[568, 320], [640, 360], [667, 375], [844, 390], [932, 430]], // and on their side
      ...[[768, 954], [1024, 700], [1366, 600], [1366, 650], [1920, 1080]],
    ]) {
      const size = `${width} × ${height}`;
      await page.setViewportSize({ width, height });
      await expect(again).toBeInViewport({ ratio: 1 });

      const parts = {
        headline: 'app-entrance h1',
        'the sentence under it': 'app-entrance .idea',
        button: 'app-entrance a.button',
        'the line about the maker': 'app-entrance .maker',
        'the words about the hall': 'app-showroom-canvas [role=alert]',
        'the legal text': 'body footer p',
        'the way to the credits': 'body footer .credits',
        'the way to the settings': 'body footer .as-link',
      };
      // On its side a phone has no room for the last line. It comes below the picture, and the page scrolls to it.
      const low = height <= 512;
      // The words follow the panel with the next picture of the page.
      await expect.poll(() => misplaced(page, parts, low), { message: size }).toEqual([]);
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      const lastLine = (await page.locator('body footer').boundingBox())!;
      expect(Math.abs(scrolls - (low ? lastLine.height : 0)), `${size} scrolls`).toBeLessThan(1);
    }
  });

  // With the spacing of WCAG 1.4.12 the words are a fifth longer.
  test('the panel of a car never scrolls sideways, also with the text spacing that a reader may ask for', async ({
    page,
  }) => {
    // On a phone the options show one tab at a time, and the switches are in the last one.
    for (const address of [car, `${car}/configure`, `${car}/configure?part=light`]) {
      await open(page, address);
      await fillThePicture(page, address);
      for (const spacing of ['as it is', 'with more space']) {
        if (spacing !== 'as it is') {
          await page.addStyleTag({
            content: `* {
              line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }`,
          });
        }
        for (const [width, height] of [
          ...[[320, 664], [390, 664], [750, 331], [768, 954], [800, 954], [824, 954], [1024, 954], [1366, 954]],
        ]) {
          await page.setViewportSize({ width, height });
          const wrong = await page.evaluate(() => {
            const list = document.querySelector('.panel .inside')!;
            const found = list.scrollWidth > list.clientWidth ? ['the options scroll sideways'] : [];
            for (const name of ['.panel .tabs', '.panel .inside', 'app-car-foot', 'app-picture-floor']) {
              const frame = document.querySelector(name)!;
              const { left, right } = frame.getBoundingClientRect();
              for (const part of frame.querySelectorAll('label, button, a, dt, dd, p, h1, .line')) {
                const box = part.getBoundingClientRect();
                const words = part.textContent!.replace(/\s+/g, ' ').trim();
                if (box.width > 1 && (box.left < left - 0.5 || box.right > right + 0.5)) {
                  found.push(`"${words}" leaves ${name}`);
                }
                // The mark of a switch would lie over the name of the one beside it, and take its clicks.
                if (part.matches('button') && part.scrollWidth > part.clientWidth) {
                  found.push(`what is in "${words}" leaves it`);
                }
              }
            }
            return found;
          });
          expect(wrong, `${address} at ${width} px, ${spacing}`).toEqual([]);
        }
      }
    }
  });

  // At a zoom of 200% an iPhone 14 gives the page 195 px, and most Android phones 180. No page scrolls sideways, so
  // what lies beside the window can be neither read nor reached.
  test('nothing leaves "Settings" and "Share" or the window, also with the text spacing that a reader may ask for', async ({
    page,
  }) => {
    // One more short link than that to the car that shows, so that "Share" has all of its parts.
    const { slug, card, views } = second;
    const kept = { shareCode: '2bbbbbbb', carSlug: slug, viewCode: views[0].code, lines: [] };
    const build = { ...kept, basePrice: card.basePrice, totalPrice: card.basePrice, savedAtUtc: '2026-11-30T11:30:00Z' };
    await page.addInitScript((links) => localStorage.setItem('longhall.links', links), JSON.stringify([build]));
    const outside = (id: string) =>
      page.evaluate((id) => {
        const panel = document.querySelector(id)!;
        const { left, right, top, bottom } = panel.getBoundingClientRect();
        const found = [...panel.querySelectorAll('h2, h3, label, legend, dt, dd, button, button span, a, img, p')]
          .filter((part) => {
            const box = part.getBoundingClientRect();
            return box.width > 1 && (box.left < left || box.right > right);
          })
          .map((part) => part.textContent!.trim());
        if (panel.scrollWidth > panel.clientWidth) found.push('the panel scrolls sideways');
        const track = panel.querySelector('.track');
        if (track && track.getBoundingClientRect().width < 36) found.push('the switch is squeezed');
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) found.push('the panel leaves the window');
        return found;
      }, id);

    for (const id of ['#settings', '#share']) {
      await open(page, `${car}/configure`);
      if (id === '#settings') await page.getByRole('button', { name: 'Settings' }).click();
      else await makeShortLink(page);
      await expect(page.locator(id)).toBeVisible();
      if (id === '#share') await expect(page.locator(id).getByRole('listitem')).toHaveCount(1);
      for (const spacing of ['', 'with more space']) {
        if (spacing) {
          await page.addStyleTag({
            content: '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
          });
        }
        for (const [width, height] of [
          ...[[320, 568], [390, 664], [568, 320], [750, 331], [768, 954], [1366, 650]],
          ...[[320, 256], [195, 332]],
        ]) {
          await page.setViewportSize({ width, height });
          expect(await outside(id), `${id} at ${width} × ${height} ${spacing}`).toEqual([]);
        }
      }
    }
  });

  test('the tick on a chosen option covers no letter of its name', async ({ page }) => {
    const found: string[] = [];
    for (const { slug } of cars) {
      await open(page, `/cars/${slug}/configure`);
      // Each option gets the tick that it has when it is chosen.
      await page.addStyleTag({ content: 'app-option-tiles .tick { display: block !important }' });
      for (const [width, height] of [
        [320, 568], [344, 720], [360, 640], [390, 664], [430, 740], [640, 360], [750, 331], [768, 1024], [1366, 650],
        [1920, 1080],
      ]) {
        await page.setViewportSize({ width, height });
        for (const name of ['Paint', 'Wheels', 'Light']) {
          if (await tab(page, name).isVisible()) await tab(page, name).click();
          found.push(
            ...(await page.locator('app-option-tiles label').evaluateAll(
              (tiles, where) =>
                tiles.flatMap((tile) => {
                  const tick = tile.querySelector('.tick')!.getBoundingClientRect();
                  const name = document.createRange();
                  name.selectNodeContents(tile.querySelector('.name')!);
                  // The highest letters begin a good quarter of the line below its top.
                  const covers = [...name.getClientRects()].some(
                    ({ right, top, height }) => right > tick.left && top + height / 4 < tick.bottom,
                  );
                  return covers ? [`${where}: ${name}`] : [];
                }),
              `${width} × ${height}`,
            )),
          );
        }
      }
    }
    expect([...new Set(found)]).toEqual([]);
  });

  test('nothing leaves an upright phone at its sides, also at a zoom of 200%', async ({ page }) => {
    const beside: string[] = [];
    for (const address of [...pages, '/garage']) {
      await open(page, address);
      await fillThePicture(page, address);
      for (const viewport of [{ width: 240, height: 426 }, { width: 195, height: 332 }, { width: 180, height: 320 }]) {
        await page.setViewportSize(viewport);
        const words = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('button, a, label, input, h1, h2, p, dt, dd')]
            .filter((part) => {
              const { width, left, right } = part.getBoundingClientRect();
              const isTooFull = part.matches('button') && part.clientWidth > 1 && part.scrollWidth > part.clientWidth;
              return width > 1 && (left < -0.5 || right > innerWidth + 0.5 || isTooFull);
            })
            .map((part) => part.ariaLabel ?? part.innerText.replace(/\s+/g, ' ').slice(0, 30)),
        );
        beside.push(...words.map((name) => `${address} at ${viewport.width} px: ${name}`));
      }
    }
    expect(beside).toEqual([]);
  });

  // On a slow line it stands there for a while.
  test('the loading bar with its words touches nothing and leaves no window, also with a notice', async ({ page }) => {
    const found: string[] = [];
    const look = async (address: string, parts: Record<string, string>) => {
      await open(page, address);
      await expect(page.locator('app-loading-screen p')).toContainText(' MB');
      await expect(page.getByRole('alert')).toHaveCount('the notice' in parts ? 1 : 0);
      if (address === '/hall') await page.getByRole('button', { name: 'Walk on' }).click();
      for (const [width, height] of [
        ...[[1366, 650], [390, 664], [320, 568], [568, 320], [400, 300]],
        ...[[240, 426], [195, 332], [180, 320]], // at a zoom of 200%
      ]) {
        await page.setViewportSize({ width, height });
        const wrong = await misplaced(page, { 'the loading bar': 'app-loading-screen', ...parts }, height <= 512);
        found.push(...wrong.map((words) => `${address} at ${width} × ${height}: ${words}`));
      }
    };
    const inTheHall = {
      'the bar on top': 'app-top-bar header',
      'the words about that step': 'app-hint p',
      'the dial': 'app-dial',
    };
    const atACar = {
      'the bar on top': 'app-top-bar header',
      'the row of views': '[aria-label=Views]',
      'the panel': '.panel',
    };

    // The hall and the cars are on their way for ever.
    await page.route('**/models/**', () => undefined);
    await look('/', { 'the button': 'app-entrance a.button', 'the line about the maker': 'app-entrance .maker' });
    await look('/hall', inTheHall);
    await look(car, atACar);

    // One of them cannot come.
    await page.route(`**/models/${first.slug}/**`, (route) => route.abort());
    const notice = { 'the notice': 'app-showroom-canvas .notice' };
    await look('/hall', { ...inTheHall, ...notice });
    await look(car, { ...atACar, ...notice });

    expect(found).toEqual([]);
  });

  // The names of all cars need some width. In a narrower window each car has a piece of the line, and a row above it
  // says the name of the one under the mouse.
  test('the names on the dial never touch or leave the window, and each car can be reached', async ({ page }) => {
    await open(page, '/hall');
    // The cars come with the catalogue file.
    const ways = page.locator('app-dial li a');
    await expect(ways).toHaveCount(cars.length);
    for (const width of [320, 344, 360, 390, 430, 568, 640, 768, 844, 1023, 1024, 1100, 1280, 1366, 1920]) {
      await page.setViewportSize({ width, height: 700 });
      const shown: { name: string; left: number; right: number }[] = [];
      const wrong: string[] = [];
      // The names fade from one kind of dial to the other.
      await expect.poll(() => fades(page)).toBe(false);
      let beside = 0;
      for (const way of await ways.all()) {
        await page.mouse.move(1, 1);
        const read = () =>
          way.evaluate((link) => {
            const words = link.querySelector('.words')!;
            const letters = document.createRange();
            letters.selectNodeContents(words);
            const { left, right } = letters.getBoundingClientRect();
            const box = link.getBoundingClientRect();
            // WCAG 2.5.8 asks for a square of 24 px.
            const middle = (box.left + box.right) / 2;
            const free = (top: number) =>
              [-11.5, 0, 11.5].every((x) =>
                [0.5, 12, 23.5].every((y) => document.elementFromPoint(middle + x, top + y)?.closest('a') === link),
              );
            const tops = Array.from({ length: Math.max(0, Math.floor(box.height - 23)) }, (_, k) => box.top + k);
            const name = words.textContent!.trim();
            const visible = getComputedStyle(words).opacity === '1';
            return { name, visible, left, right, room: tops.some(free), window: innerWidth };
          });
        const { visible, room, name } = await read();
        if (visible) beside++;
        if (!room) wrong.push(`${name} has no 24 px to hit`);
        await way.hover();
        await expect(way.locator('.words'), `${name} under the mouse, at ${width} px`).toHaveCSS('opacity', '1');
        const under = await read();
        if (under.left < 0 || under.right > under.window) wrong.push(`${name} leaves the window`);
        shown.push(under);
      }
      for (const [k, { name, right }] of (beside > 0 ? shown : []).entries()) {
        const next = shown[k + 1];
        if (next && next.left - right < 8) wrong.push(`${name} touches ${next.name}`);
      }
      expect(wrong, `${width} px`).toEqual([]);
      // At the doors no car is ahead. So a narrow dial says no name until the mouse asks for one.
      expect(beside, `${width} px`).toBe(width < 640 ? 0 : cars.length);
    }
  });

  test('the last line over the hall is one line, with the way to the credits at its end', async ({ page }) => {
    await open(page, '/hall');
    const footer = page.getByRole('contentinfo');
    const words = footer.locator('p');
    await expect(words).toHaveText('By Christian Canlas. Not affiliated with any car maker. Prices are invented.');
    const [line, text, credits] = await Promise.all(
      [footer, words, footer.getByRole('link', { name: 'Credits' })].map((part) => part.boundingBox()),
    );
    expect(line!.y + line!.height).toBe(laptop.height);
    expect(text!.height).toBeLessThan(20);
    expect(credits!.x).toBeGreaterThan(text!.x + text!.width);
    // Only a page to read has room for the rest, and for which version this is.
    await expect(footer.getByText('Version')).toHaveCount(0);
    await open(page, '/about');
    await expect(footer).toContainText('Longhall is a non-commercial portfolio project');
    await expect(footer.getByText('Version')).toBeVisible();
  });

  // An iPhone 14, one that is folded, a large and a small one, and a tablet, all held upright.
  test('on an upright phone the last line is short, stands in the middle, and is never cut', async ({ page }) => {
    await open(page, '/hall');
    const footer = page.getByRole('contentinfo');
    for (const [width, height] of [[390, 664], [344, 882], [430, 932], [320, 568], [768, 954]]) {
      const size = `${width} × ${height}`;
      await page.setViewportSize({ width, height });
      await expect(footer.getByText('Prices are invented.'), size).toBeHidden();
      const { x, y, width: wide, height: high } = (await footer.locator('p').boundingBox())!;
      expect(high, size).toBeLessThan(20);
      expect(Math.abs(x + wide / 2 - width / 2), size).toBeLessThan(1);
      expect(x, size).toBeGreaterThanOrEqual(8);
      expect(y + high, size).toBeLessThan(height);
      expect((await footer.getByRole('link').boundingBox())!.height, size).toBeGreaterThanOrEqual(24);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), size).toBe(0);
    }
    // The link is one pixel higher than the line, and in Safari's engine its letters stand a little lower.
    await page.addStyleTag({ content: 'footer a { position: relative; top: 1px }' });
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  });

  // Some people set a least size for all letters in their browser. Then the panel of a car scrolls, and the page must
  // not, because nothing comes below it.
  test('with very large letters the page stays in its place, and the price in reach', async ({ page }) => {
    for (const address of ['/hall', car, `${car}/configure`]) {
      await open(page, address);
      await page.addStyleTag({ content: 'body * { font-size: max(24px, 1em) !important }' });
      for (const [width, height] of [[1366, 650], [768, 954], [390, 664]]) {
        await page.setViewportSize({ width, height });
        const below = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        expect(below, `${address}, ${width} × ${height}`).toBe(0);
      }
    }
    await expect(share(page)).toBeInViewport({ ratio: 1 });
  });

  // Each system draws the letters a little wider or narrower. So this window is a little narrower than any phone. Only
  // the name of a car gives way, and ends with "…".
  test('the bar on top has room to spare on the smallest phone', async ({ page }) => {
    await page.setViewportSize({ width: 312, height: 568 });
    for (const address of ['/hall', '/about', car]) {
      await open(page, address);
      const squeezed = await page.locator('app-top-bar header').evaluate((bar) =>
        [...bar.querySelectorAll('a, button')]
          .filter((part) => part.checkVisibility())
          .map((part) => ({ part, width: part.getBoundingClientRect().width }))
          .filter(({ part, width }) => width < 43.95 || part.scrollWidth > part.clientWidth)
          .map(({ part, width }) => `${part.textContent!.trim()}: ${width.toFixed(1)} px, needs ${part.scrollWidth}`),
      );
      expect(squeezed, address).toEqual([]);
    }
  });

  // The button gets the sign of the wait and then other words, and the words beside it change three times. On a tablet
  // they stand below it.
  for (const [width, height] of [[1366, 650], [768, 954]]) {
    test(`in "Share" nothing moves from the wish for a short link to the link, at ${width} × ${height}`, async ({
      page,
    }) => {
      let answer = () => {};
      const held = new Promise<void>((letGo) => (answer = letGo));
      await page.route('**/api/v1/builds/**', async (route) => {
        await held;
        await route.fallback();
      });
      await page.setViewportSize({ width, height });
      await open(page, `${car}/configure`);
      await share(page).click();
      const places = () =>
        sharing(page).evaluate((panel) =>
          ['.short .button', '.short p', '.kept'].map((part) => {
            const { left, top } = panel.querySelector(part)!.getBoundingClientRect();
            return `${part} at ${Math.round(left)}, ${Math.round(top)}`;
          }),
        );
      const before = await places();

      await short(page).getByRole('button').click();
      await expect(short(page)).toContainText('on its way');
      expect(await places()).toEqual(before);
      await expect(short(page)).toContainText('You may close this');
      expect(await places()).toEqual(before);
      answer();
      await expect(shortLink(page)).toBeVisible();
      expect(await places()).toEqual(before);
    });
  }
});

test.describe('the signs', () => {
  test.use({ viewport: laptop });

  test("the keyboard's ring is white, lies outside the orange mark of a choice, and is never cut", async ({
    page,
  }) => {
    // With other rims, so that "Reset" is there.
    await open(page, `${car}/configure?o=${anotherOf(first, 'rims').code}`);

    /** The ring around what has the focus: for an option that is the tile around its radio button. */
    const ring = () =>
      page.evaluate(() => {
        const focused = document.activeElement;
        const shown = focused?.closest('app-option-tiles label') ?? focused;
        if (!focused || !shown || focused === document.body) {
          return null;
        }
        const { outlineColor, outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(shown);
        const reach = parseFloat(outlineWidth) + parseFloat(outlineOffset);
        const box = shown.getBoundingClientRect();
        const list = shown.closest('.panel .inside, app-side-panel');
        const { left, right, top, bottom: lower } =
          list?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
        // A shade of 28 px lies over the lower edge of the list, but not at its end.
        const goesOn = !!list && list.scrollHeight - list.clientHeight - list.scrollTop > 1;
        const bottom = lower - (goesOn ? 28 : 0);
        return {
          what: shown.textContent?.replace(/\s+/g, ' ').trim(),
          ring: `${outlineWidth} ${outlineStyle} ${outlineColor}`,
          // The orange frame of a tile ends at its edge.
          gap: !shown.matches('label') || parseFloat(outlineOffset) >= 2,
          whole:
            box.top - reach >= top &&
            box.bottom + reach <= bottom &&
            box.left - reach >= left &&
            box.right + reach <= right,
        };
      });
    const walk = async (key: string) => {
      const stops = [];
      for (let presses = 0; presses < 40; presses++) {
        await page.keyboard.press(key);
        const stop = await ring();
        if (!stop) {
          break;
        }
        stops.push(stop);
      }
      return stops;
    };

    // Down through all of the page, the bar on top, the views, the panel and the last line, and back up again.
    const stops = [...(await walk('Tab')), ...(await walk('Shift+Tab'))];
    expect(stops.length).toBeGreaterThan(50);

    // The panels that lie over the options, each from its first button on.
    for (const show of [() => makeShortLink(page), () => page.getByRole('button', { name: 'Settings' }).click()]) {
      await show();
      const panel = page.locator('app-side-panel:popover-open');
      await expect(panel.getByRole('heading', { level: 2 })).toBeVisible();
      if (await shortLink(page).isVisible()) await shortLink(page).focus();
      const inThere = [...(await walk('Shift+Tab')), ...(await walk('Tab'))];
      expect(inThere.length).toBeGreaterThan(20);
      stops.push(...inThere);
    }
    expect(stops.filter(({ ring }) => ring !== `2px solid ${white}`)).toEqual([]);
    expect(stops.filter(({ gap }) => !gap)).toEqual([]);
    expect(stops.filter(({ whole }) => !whole)).toEqual([]);
  });

  const inTheBar = (page: Page, role: 'link' | 'button', name: string | RegExp) =>
    page.getByRole('banner').getByRole(role, { name });
  const inFooter = (page: Page, name: string) => page.getByRole('contentinfo').getByRole('link', { name });

  /** What a click changes, by page. */
  const reacts = (): Record<string, (page: Page) => Record<string, Locator>> => ({
    // First, because whoever has been in the hall starts there.
    '/': (page) => ({ 'Open the hall': page.getByRole('link', { name: 'Open the hall' }) }),
    '/hall': (page) => ({
      'the way out': inTheBar(page, 'link', 'Longhall, back to the street'),
      'the list of cars': inTheBar(page, 'button', 'All cars'),
      'How it works': inTheBar(page, 'link', 'How it works'),
      Settings: inTheBar(page, 'button', 'Settings'),
      'a name on the dial': page.locator('app-dial').getByRole('link', { name: cars.at(-1)!.name }),
      'one step on': page.getByRole('button', { name: 'Walk on' }),
      'the maker': inFooter(page, 'Christian Canlas'),
      Credits: inFooter(page, 'Credits'),
    }),
    [car]: (page) => ({
      'to the hall': inTheBar(page, 'link', 'Longhall, to the hall'),
      'the name of the car': inTheBar(page, 'button', first.name),
      'Next car': inTheBar(page, 'link', `Next car: ${second.name}`),
      'the other tab': tab(page, 'Options'),
      'another paint': option(page, anotherOf(first, 'paint')),
      'a source': page.locator('.sources a').first(),
      'All options': page.getByRole('link', { name: 'All options' }),
      'another view': viewButton(page, first.views[1]),
      Turn: turnButton(page),
      'a button that turns the car': page.getByRole('button', { name: 'Turn left', exact: true }),
      Credits: inFooter(page, 'Credits'),
    }),
    // With other rims, so that "Reset" is there.
    [`${car}/configure?o=${anotherOf(first, 'rims').code}`]: (page) => ({
      // Every colour, because the sign has to show on a dark one as well as on a light one.
      ...Object.fromEntries(
        optionsOf(first, 'paint')
          .filter(({ isDefault }) => !isDefault)
          .map((paint) => [paint.label, option(page, paint)]),
      ),
      'a finish': option(page, anotherOf(first, 'finish')),
      'the other rims': option(page, standardOf(first, 'rims')),
      'a switch that is on': toggle(page, groupOf(first, 'headlights')),
      'the way to what does not show': page.getByRole('button', { name: 'See the rear' }),
      Reset: page.getByRole('button', { name: 'Reset' }),
      Share: share(page),
      'the other tab': tab(page, 'The car'),
    }),
    [`${car}/configure`]: (page) => ({
      'the long link': sharing(page).locator('.address'),
      'Copy link': sharing(page).getByRole('button', { name: 'Copy link' }),
      'the short link': shortLink(page),
      'Copy short link': sharing(page).getByRole('button', { name: 'Copy short link' }),
      Close: sharing(page).getByRole('button', { name: 'Close' }),
    }),
    '/about': (page) => ({
      'to the hall': inTheBar(page, 'link', 'Longhall, to the hall'),
      'another paint': paintByName(page, anotherOf(first, 'paint')),
      'the main button': page.getByRole('link', { name: 'Write to me on GitHub' }),
      'the case study': page.getByRole('link', { name: 'Read the case study' }),
      'what inspired it': page.getByRole('link', { name: 'Bayline' }),
      'the way to the rows': page.getByRole('link', { name: 'Change a row yourself' }),
    }),
    '/about/rows': (page) => ({
      'another paint': option(page, anotherOf(first, 'paint')),
      'the colour of a row': page.getByLabel('Pick a colour for Body_Paint'),
      'the seed file': page.getByRole('link', { name: 'option-groups.json' }),
      'the way back': page.getByRole('link', { name: 'Back to How it works' }),
    }),
    '/credits': (page) => ({
      'How it works': inFooter(page, 'How it works'),
      'a source': page.getByRole('main').getByRole('listitem').getByRole('link').first(),
    }),
    '/garage': (page) => ({
      'a car': page.getByRole('main').getByRole('listitem').getByRole('link').first(),
      'Go to the hall': page.getByRole('link', { name: 'Go to the hall' }),
    }),
  });
  /** What a click would leave as it is. */
  const staysStill = (): Record<string, (page: Page) => Record<string, Locator>> => ({
    '/hall': (page) => ({ 'no step back from the doors': page.getByRole('button', { name: 'Walk back' }) }),
    '/about': (page) => ({ 'the paint of the car': paintByName(page, standardOf(first, 'paint')) }),
    [car]: (page) => ({
      'no car before the first': inTheBar(page, 'link', 'Previous car'),
      'the open tab': tab(page, 'The car'),
      'the chosen paint': option(page, standardOf(first, 'paint')),
      'the view that shows': viewButton(page, first.views[0]),
    }),
    [`${car}/configure?v=side`]: (page) => ({
      'the open tab': tab(page, 'Options'),
      'the chosen finish': option(page, standardOf(first, 'finish')),
    }),
    '/about/rows': (page) => ({
      'nothing to put back': page.getByRole('button', { name: 'Put it back' }),
      'the chosen paint': option(page, standardOf(first, 'paint')),
    }),
  });

  /** How a control and its parts look, as far as a mouse can change it. */
  const look = (target: Locator) =>
    target.evaluate((element) =>
      [element, ...element.querySelectorAll('*')].map((part) => {
        const { borderColor, backgroundColor, boxShadow, color, textDecoration } = getComputedStyle(part);
        const { textDecorationLine } = getComputedStyle(part);
        const line = textDecorationLine === 'none' ? '' : textDecoration;
        return [borderColor, backgroundColor, boxShadow, color, line].join(' | ');
      }),
    );
  /** The names of the controls whose look changes when the mouse comes over them. */
  async function changing(page: Page, controls: Record<string, Locator>): Promise<string[]> {
    const names: string[] = [];
    for (const [name, control] of Object.entries(controls)) {
      await page.mouse.move(1, 1);
      const before = await look(control);
      await control.hover();
      if ((await look(control)).join() !== before.join()) {
        names.push(name);
      }
    }
    return names;
  }

  test('what a click changes shows that under the mouse, and nothing else does', async ({ page }) => {
    for (const [address, controls] of Object.entries(reacts())) {
      await openWhole(page, address);
      expect(await changing(page, controls(page)), address).toEqual(Object.keys(controls(page)));
    }
    for (const [address, controls] of Object.entries(staysStill())) {
      await openWhole(page, address);
      expect(await changing(page, controls(page)), address).toEqual([]);
    }
  });

  // Until something happens, only this says that the page has got the press. A word with a line under it is enough of a
  // sign by itself.
  test('what is pressed looks different from what lies under the mouse', async ({ page }) => {
    const same: string[] = [];
    let pressed = 0;
    for (const [address, controls] of Object.entries(reacts())) {
      await openWhole(page, address);
      // The press is what counts here, and not where it leads.
      await page.evaluate(() =>
        addEventListener('click', (event) => (event.preventDefault(), event.stopImmediatePropagation()), true),
      );
      for (const [name, control] of Object.entries(controls(page))) {
        await page.mouse.move(1, 1);
        const underlined = await control.evaluate((element) =>
          getComputedStyle(element).textDecorationLine.includes('underline'),
        );
        if (underlined) continue;
        await control.hover();
        const under = await look(control);
        await page.mouse.down();
        if ((await look(control)).join() === under.join()) same.push(`${name} on ${address}`);
        await page.mouse.up();
        pressed++;
      }
    }
    expect(same).toEqual([]);
    expect(pressed).toBeGreaterThan(20);
  });

  test('a page for something that does not exist shows the cars at once, and one button, which leads to the hall', async ({
    page,
  }) => {
    await page.route('**/api/v1/builds/by-code/*', (route) =>
      route.fulfill({ status: 404, headers: { 'Content-Type': 'application/problem+json' }, body: '{}' }),
    );
    const outOfSight: string[] = [];
    // Upright and on its side, where the cars stand beside the words.
    for (const [width, height] of [[1366, 650], [390, 664], [320, 568], [844, 390], [750, 331], [568, 320]]) {
      await page.setViewportSize({ width, height });
      for (const address of ['/garage', '/cars/nothing', '/cars/nothing/configure', madeForYou]) {
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^(There is no|This car is not)/);
        await page.evaluate(() => document.fonts.ready);

        const seen = async (way: Locator) => {
          const { y, height: high } = (await way.boundingBox())!;
          expect(high).toBeGreaterThanOrEqual(44);
          return y + high <= height;
        };
        const ways = page.getByRole('main').getByRole('link');
        const toTheHall = ways.last();
        await expect(toTheHall).toHaveText('Go to the hall');
        await expect(toTheHall).toHaveCSS('background-color', orange);
        if (!(await seen(ways.first()))) outOfSight.push(`the first car, ${address} at ${width} × ${height}`);
        // On the smallest phone the button follows below the cars.
        if (width !== 320 && !(await seen(toTheHall))) outOfSight.push(`the hall, ${address} at ${width} × ${height}`);
      }
    }
    expect(outOfSight).toEqual([]);
  });

  test('the cars on such a page keep to their panel, at every width that a window can have', async ({ page }) => {
    const beside: string[] = [];
    await page.goto('/garage');
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    for (let width = 180; width <= 1366; width += 31) {
      for (const height of [320, 800]) {
        await page.setViewportSize({ width, height });
        const out = await page.evaluate(() =>
          [...document.querySelectorAll('main li a')].flatMap((car) => {
            const room = car.getBoundingClientRect();
            return [...car.children]
              .map((part) => part.getBoundingClientRect())
              .filter(({ width, left, right }) => width > 0 && (left < room.left || right > room.right + 0.5));
          }).length,
        );
        if (out > 0) beside.push(`${out} parts at ${width} × ${height}`);
      }
    }
    expect(beside).toEqual([]);
  });

  test('what is chosen stays orange under the mouse, and the view that shows stays white', async ({ page }) => {
    await open(page, `${car}/configure`);

    const paint = option(page, standardOf(first, 'paint'));
    await paint.hover();
    await expect(paint).toHaveCSS('border-color', orange);
    const headlights = toggle(page, groupOf(first, 'headlights'));
    await headlights.hover();
    await expect(headlights.locator('.track')).toHaveCSS('border-color', orange);
    const view = viewButton(page, first.views[0]);
    await view.hover();
    await expect(view).toHaveCSS('background-color', white);
  });

  // Its own few colours take the place of the page's there, and it draws no shadows. So what a colour or a shadow says
  // needs another sign.
  test('in the high contrast mode of Windows every control can be seen, and what is chosen too', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', 'Safari does not run on Windows.');
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      for (const address of pages.filter((page) => page !== madeForYou)) {
        await openWhole(page, address);
        if (address === '/hall') await page.getByRole('button', { name: 'Settings' }).click();
        const faults = await page.evaluate(() => {
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.cssText = 'forced-color-adjust: none; color: Canvas';
          const ground = getComputedStyle(probe).color;
          probe.remove();
          const found: string[] = [];
          const nameOf = (element: Element) =>
            `${element.tagName}.${element.className} "${element.textContent!.replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
          const isThere = (color: string) => color !== ground && !/^rgba\(.*, 0\)$| \/ 0\)$/.test(color);

          // Every control has an edge that differs from the ground, or it is a word with a line under it. What stands
          // joined in a row has one around all of it.
          const controls = `.button:not(.quiet, app-picture-floor .above *), .segments, app-option-tiles label, .boxed,
            [role="switch"] .track, [aria-label="Views"], app-turn-pad [role="group"], app-car-views .line,
            #settings, #share, #cars`;
          for (const control of document.querySelectorAll(controls)) {
            if (!control.checkVisibility()) continue;
            const { borderTopWidth, borderTopColor } = getComputedStyle(control);
            if (parseFloat(borderTopWidth) < 1 || !isThere(borderTopColor)) found.push(`${nameOf(control)} has no edge`);
          }
          // What is chosen looks different from what is not, and so does what has nothing to do.
          const look = (element: Element) => {
            const { color, backgroundColor, borderTopColor } = getComputedStyle(element);
            return [color, backgroundColor, borderTopColor].join(' | ');
          };
          const pairs = [
            ['app-option-tiles label:has(:checked)', 'app-option-tiles label:not(:has(:checked))'],
            ['.segments label:has(:checked)', '.segments label:not(:has(:checked))'],
            ['[aria-label="Views"] [aria-pressed="true"]', '[aria-label="Views"] [aria-pressed="false"]'],
            ['app-top-bar a[aria-disabled]', 'app-top-bar a.icon:not([aria-disabled])'],
          ];
          for (const [chosen, other] of pairs) {
            const [one, two] = [document.querySelector(chosen), document.querySelector(other)];
            if (one && two && look(one) === look(two)) found.push(`${chosen} looks like ${other}`);
          }
          // A switch says with its knob whether it is on.
          for (const track of document.querySelectorAll('[role="switch"] .track')) {
            const knob = getComputedStyle(track, '::after').backgroundColor;
            if (track.checkVisibility() && knob === getComputedStyle(track).backgroundColor) {
              found.push('a switch has no knob');
            }
          }
          // Orange is a colour of the page, and none of that mode.
          for (const one of document.querySelectorAll('label:has(:checked), label:has(:checked) .tick')) {
            const { boxShadow, outlineColor, backgroundColor } = getComputedStyle(one);
            if ([boxShadow, outlineColor, backgroundColor].join().includes('255, 122, 61')) {
              found.push(`${nameOf(one)} is orange`);
            }
          }
          // A paint keeps its colour, or all of them would look alike.
          for (const paint of document.querySelectorAll<HTMLElement>('.look:not(.picture), .dot')) {
            if (getComputedStyle(paint).forcedColorAdjust !== 'none') found.push(`${nameOf(paint)} lost its colour`);
          }
          const mark = document.querySelector('app-dial .here');
          const line = document.querySelector('app-dial li a');
          if (mark && line) {
            const [here, along] = [getComputedStyle(mark), getComputedStyle(line, '::before')].map(
              ({ backgroundColor }) => backgroundColor,
            );
            if (!isThere(here)) found.push('the dial does not say where the visitor is');
            if (!isThere(along) || along === here) found.push('the dial has no line');
          }
          // Black letters on the dark picture could not be read.
          const legal = document.querySelector('.over-hall footer');
          if (legal && getComputedStyle(legal).backgroundColor !== ground) found.push('the legal text has no ground');
          // The box behind the canvas (showroom-canvas.ts) would have an edge in the colour of the words.
          const canvas = document.querySelector('app-showroom-canvas');
          if (canvas && getComputedStyle(canvas, '::before').display !== 'none') found.push('a small square shows');
          return [...new Set(found)];
        });
        expect(faults, `${address}, ${colorScheme}`).toEqual([]);
      }
    }
  });

  // The typeface asks for a line a third as high as its letters. Firefox draws it like that, and Chromium, which runs
  // these tests, does not. So the page says how thick each line is.
  test('the line under a link is thin, whatever the typeface asks for', async ({ page }) => {
    for (const address of pages) {
      await openWhole(page, address);

      const lines = await page.locator('a').evaluateAll((links) =>
        links
          .map((link) => getComputedStyle(link))
          .filter(({ textDecorationLine }) => textDecorationLine === 'underline')
          .map(({ textDecorationThickness }) => textDecorationThickness),
      );

      expect([...new Set(lines)], address).toEqual(['1px']);
    }
  });

  // After a tap the browser goes on treating what was touched as if a mouse lay over it. The mouse makes that state
  // here without setting the control off.
  test('on a touch screen a tap leaves no sign of a mouse behind', async ({ browser }) => {
    const context = await browser.newContext({ viewport: phone, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await withoutModels(page);
    await saves(page, 'saved');

    let tapped = 0;
    for (const [address, controls] of Object.entries(reacts())) {
      await openWhole(page, address);
      // A phone does not show all of them: each part of the options has a tab of its own, and the last line is short.
      const shown: Record<string, Locator> = {};
      for (const [name, control] of Object.entries(controls(page))) {
        if (await control.isVisible()) shown[name] = control;
      }
      expect(await changing(page, shown), address).toEqual([]);
      tapped += Object.keys(shown).length;
    }
    expect(tapped).toBeGreaterThan(25);
    await context.close();
  });

  // A rounded box with a ground and a border that lets it through is drawn with a shader of its own. The first one
  // that a browser meets held the picture for 78 ms, at the first "Configure" (docs/performance.md).
  test('a rounded box with a ground has an opaque border', async ({ page }) => {
    for (const address of pages) {
      await openWhole(page, address);

      const costly = await page.evaluate(() => {
        /** "rgba(1, 2, 3, 0.5)" and "color(srgb 1 1 1 / 0.5)" are half there. Without a last number a colour is whole. */
        const there = (color: string) => Number(/(?:\/|rgba\(.*,)\s*([\d.]+)\)$/.exec(color)?.[1] ?? 1);
        return [...document.querySelectorAll('body *')]
          .map((element) => ({ element, style: getComputedStyle(element) }))
          .filter(
            ({ style }) =>
              parseFloat(style.borderTopLeftRadius) > 0 &&
              parseFloat(style.borderTopWidth) > 0 &&
              there(style.backgroundColor) > 0 &&
              there(style.borderTopColor) < 1,
          )
          .map(({ element }) => element.outerHTML.slice(0, 100));
      });

      expect(costly, address).toEqual([]);
    }
  });

  // The same goes for each kind of gradient in a box with round corners and a border. The first press on "Options" held
  // the picture for 167 ms, so the canvas has one of each behind it (docs/performance.md).
  test('every kind of gradient on the tiles was drawn before, behind the picture', async ({ page }) => {
    const kinds = () =>
      page.evaluate(() => {
        /** The kinds of gradient on it and on what it draws before and after itself, in a box as those of the tiles. */
        const on = (element: Element) =>
          [undefined, '::before', '::after'].flatMap((part) => {
            const style = getComputedStyle(element, part);
            const drawn = part === undefined || !['none', 'normal'].includes(style.content);
            return drawn && parseFloat(style.borderTopLeftRadius) > 0 && parseFloat(style.borderTopWidth) > 0
              ? (style.backgroundImage.match(/(linear|radial|conic)-gradient/g) ?? [])
              : [];
          });
        const all = (selector: string) => [
          ...new Set([...document.querySelectorAll(selector)].flatMap(on)),
        ];
        return { before: all('app-showroom-canvas').sort(), tiles: all('app-car-page *').sort() };
      });
    /** What nobody sees at all is not drawn, and then the graphics card has made nothing. */
    const box = () =>
      page.locator('app-showroom-canvas').evaluate((element) => {
        const { display, visibility, width, height } = getComputedStyle(element, '::before');
        return { display, visibility, width, height };
      });

    for (const { slug } of cars) {
      await open(page, `/cars/${slug}/configure`);

      const { before, tiles } = await kinds();
      expect(tiles, slug).toEqual(['linear-gradient', 'radial-gradient']);
      expect(before, slug).toEqual(tiles);
      await expect
        .poll(box, slug)
        .toEqual({ display: 'block', visibility: 'visible', width: '8px', height: '8px' });
    }
  });

  // And for a whole picture that fades, as the still picture does when it goes. That held the picture for 33 to 50 ms, in
  // the hall while the camera flew to the first car already.
  test('the still picture is drawn as one that fades from the start, not only when it goes', async ({ page }) => {
    await page.route('**/models/**', () => {}); // So it stays.
    for (const address of ['/', '/hall', car]) {
      await page.goto(address);
      const picture = page.locator('app-still');
      await expect(picture, address).toBeVisible();

      const { opacity, willChange } = await picture.evaluate((element) => {
        const { opacity, willChange } = getComputedStyle(element);
        return { opacity: Number(opacity), willChange };
      });
      expect(willChange, address).toBe('opacity');
      // Less than one of the 255 steps would count as nothing, and more than a few would show.
      const steps = 255 - Math.round(255 * opacity);
      expect(steps, address).toBeGreaterThanOrEqual(1);
      expect(steps, address).toBeLessThanOrEqual(5);
    }
  });

  // And for the first thing that moves, with one more for a thing that moves and fades. That held the picture for 11 to
  // 22 ms, a second after the visitor had come. So the drawing of a hint moves as soon as it is there, hardly to be seen.
  test('the drawing of a hint settles at once, and its parts only move', async ({ page }) => {
    await open(page, '/hall');

    const { first, changes, start } = await page.evaluate(() => {
      type Rule = CSSRule & { cssRules?: CSSRuleList; style?: CSSStyleDeclaration };
      /** A rule and all that it holds. */
      const whole = (rule: Rule): Rule[] => [rule, ...[...(rule.cssRules ?? [])].flatMap(whole)];
      const rules = [...document.styleSheets]
        .map(({ cssRules }) => [...cssRules].flatMap(whole))
        .find((rules) => rules.some(({ style }) => style?.animationName?.includes('roll-both')))!;
      const movements = rules.flatMap(({ style }) => (style?.animationName ? [style.animationName.split(', ')] : []));
      const starts = rules.filter((rule) => rule.constructor.name === 'CSSStartingStyleRule').flatMap(whole);
      return {
        // Angular puts a name of its own before each.
        first: [...new Set(movements.map(([name]) => name.split('_').at(-1)).filter((name) => name !== 'none'))],
        changes: [...new Set(rules.filter((rule) => rule instanceof CSSKeyframeRule).flatMap(({ style }) => [...style!]))],
        start: Number(starts.find(({ style }) => style?.opacity)?.style?.opacity),
      };
    });

    expect(first).toEqual(['settle']);
    expect(changes).toEqual(['transform']);
    expect(255 * start).toBeGreaterThan(1);
    expect(255 * start).toBeLessThan(5);
  });
});
