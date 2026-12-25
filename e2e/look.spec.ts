import { expect, Locator, Page, Route } from '@playwright/test';
import { anotherOf, cars, groupOf, money, optionsOf, standardOf } from './catalogue';
import {
  choices,
  contrastOver,
  misplaced,
  option,
  paintByName,
  save,
  saved,
  test,
  toggle,
  viewButton,
} from './showroom';

/**
 * The rules of the page's look (section 2.3 of PLAN.md). They are checked in a browser, because only a browser works
 * out sizes, places and colours. None of them needs the hall, so its models are kept away, and the tests are quick
 * without a graphics card too.
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/models/**', (route) => route.abort());
  await saves(page, 'saved');
});

const [first, second] = cars;
const car = `/cars/${first.slug}`;
/** The longest code of its options, for the longest words that the page can show. */
const longestCode = first.optionGroups
  .flatMap(({ options }) => options.map(({ code }) => code))
  .reduce((one, other) => (other.length > one.length ? other : one));
/** Its page waits for the build, because in these tests nobody answers. */
const shortLink = '/b/7kq2m9xt';
/** The street comes first: whoever has been in the hall starts there the next time. */
const pages = ['/', '/hall', car, `${car}/configure`, shortLink, '/about', '/credits', '/cars/nothing'];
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

/** Opens a page with all that it can show: the configurator after "Save", with the short link. */
async function openWhole(page: Page, address: string): Promise<void> {
  await open(page, address);
  if (address.endsWith('/configure')) {
    await save(page).click();
    await expect(saved(page)).toContainText(`Saved on 3 November 2026 at ${money(first.card.basePrice)}.`);
  }
}

/**
 * What the API says to "Save" from now on. The answers are made up, so that these tests put nothing into the
 * database and use up none of the ten saves a minute.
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
            shareCode: '7kq2m9xt',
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

  test('is wide in the name of a car, its power and the total', async ({ page }) => {
    const name = page.getByRole('heading', { level: 1 });
    await open(page, car);
    await expect(name).toHaveCSS('font-stretch', '125%');
    await expect(page.locator('app-rolling-counter .wheels')).toHaveCSS('font-stretch', '125%');

    await open(page, `${car}/configure`);
    await expect(name).toHaveCSS('font-stretch', '125%');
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

  test('shows whole digits in the rolling number, also with the text spacing that a reader may ask for', async ({
    page,
  }) => {
    await open(page, car);
    // What WCAG 1.4.12 lets a reader set, without anything getting lost.
    await page.addStyleTag({
      content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
    });

    /** What each wheel shows: the digit in its window, and how far it reaches out of the window. */
    const wheels = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('app-rolling-counter .wheel')].map((wheel) => {
          const window = wheel.getBoundingClientRect();
          const middle = (window.top + window.bottom) / 2;
          const digits = [...wheel.querySelectorAll('.strip > span')].map((span) => {
            const letters = document.createRange();
            letters.selectNodeContents(span);
            return { digit: span.textContent?.trim(), box: letters.getBoundingClientRect() };
          });
          const [nearest] = digits
            .map(({ digit, box }) => ({ digit, box, off: Math.abs((box.top + box.bottom) / 2 - middle) }))
            .sort((one, other) => one.off - other.off);
          return {
            digit: nearest.digit,
            inTheMiddle: nearest.off < 1.5,
            cut: Math.max(0, window.left - nearest.box.left, nearest.box.right - window.right) > 0.5,
            width: Math.round(window.width),
          };
        }),
      );

    // The number rolls for about a second.
    const power = first.card.headline.find(({ key }) => key === 'power')!.number;
    await expect
      .poll(async () => (await wheels()).map(({ digit, inTheMiddle, cut }) => ({ digit, inTheMiddle, cut })))
      .toEqual([...`${power}`].map((digit) => ({ digit, inTheMiddle: true, cut: false })));
    // Wheels of one width, with the normal digits of the typeface: its digits of one width have a slashed nought.
    expect(new Set((await wheels()).map(({ width }) => width)).size).toBe(1);
    await expect(page.locator('app-rolling-counter')).toHaveCSS('font-variant-numeric', 'normal');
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
      for (const address of ['/', '/hall', car, `${car}/configure`, shortLink]) {
        const letTheCatalogueCome = await holdTheCatalogue(page);
        const frame = async () => {
          await page.evaluate(() => document.fonts.ready);
          // Two pictures later the page shows whatever has just come.
          await page.evaluate(() => new Promise((shown) => requestAnimationFrame(() => requestAnimationFrame(shown))));
          const footer = (await page.locator('app-root > footer').boundingBox())!;
          return { ...footer, strip: await page.locator('.light-strip').isVisible() };
        };
        await page.goto(address);
        await expect(page.getByRole('progressbar', { name: 'Loading the hall' }), address).toBeVisible();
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

  // The hall has light walls and lit windows in the colours of the cars, so the picture gets darker towards its end.
  test('the words on the picture of "How it works" can be read in every window', async ({ page }) => {
    await open(page, '/about');
    await page.addStyleTag({
      content: `
        .band :is(h1, p) { width: fit-content }
        .band * { color: transparent !important; text-decoration-color: transparent !important }`,
    });
    for (const [width, height] of [
      ...[[195, 332], [320, 568], [390, 664], [430, 932]], // phones held upright, the first zoomed in
      ...[[568, 320], [844, 390]], // and on their side
      ...[[768, 1024], [1024, 700], [1366, 400], [1366, 768], [1920, 1080], [2560, 1300]],
    ]) {
      await page.setViewportSize({ width, height });
      for (const words of ['h1', 'p']) {
        const contrast = await contrastOver(page, page.locator(`.band ${words}`), [236, 238, 241]);
        expect(contrast, `${words} at ${width} × ${height}`).toBeGreaterThan(4.5);
      }
    }
  });

  test('the Credits page ends below its words when the models do not come', async ({ page }) => {
    await page.route('**/catalogue/catalogue.json', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/credits');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    expect((await page.locator('app-credits ul').boundingBox())!.height).toBe(0);
  });

  test.use({ viewport: laptop });

  const place = async (target: Locator) => ({
    box: await target.boundingBox(),
    size: await target.evaluate((element) => getComputedStyle(element).fontSize),
  });

  test('"Configure" leaves the name of the car where it stands, in the same size', async ({ page }) => {
    await open(page, car);
    const before = await place(page.getByRole('heading', { level: 1, name: first.name }));

    await page.getByRole('link', { name: 'Configure' }).click();

    const name = page.getByRole('heading', { level: 1, name: `Configure the ${first.name}` });
    await expect(name).toBeVisible();
    expect(await place(name)).toEqual(before);
  });

  test('the page of a car needs no scrolling, also in a low window', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 600 });
    await open(page, car);

    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(600);
  });

  test('a short link that waits for its build has the dial where the hall has it', async ({ page }) => {
    for (const viewport of [laptop, phone, { width: 640, height: 360 }]) {
      await page.setViewportSize(viewport);
      await open(page, '/hall');
      const inTheHall = await page.locator('app-dial').boundingBox();

      await open(page, shortLink);

      expect(await page.locator('app-dial').boundingBox(), `${viewport.width} px wide`).toEqual(inTheHall);
    }
  });

  // The line about the prices changes while the API wakes up. A second row of it would push the options down, away
  // from the mouse that aims at one.
  test('the options keep their place, whatever the line about the prices says', async ({ page }) => {
    const sizes = {
      laptop,
      'an iPad held upright': { width: 768, height: 954 },
      'a small phone': { width: 375, height: 667 },
      'a narrow phone': { width: 344, height: 700 },
      'a small phone on its side': { width: 667, height: 375 },
    };
    // The page's time stands still but for these moments to draw in. So its words stay while they are measured, also
    // on a busy computer: "Asking" shows for two seconds only. The clock runs until it is stopped, and cannot stop at
    // a moment that is over, so that moment lies far ahead.
    await page.clock.install({ time: '2026-11-03T11:30:00Z' });
    await page.clock.pauseAt('2026-11-03T12:00:00Z');
    const draw = () => page.clock.runFor(50);
    const places: Record<string, Record<string, number>> = {};
    const says = async (words: string) => {
      const read = async () => {
        await draw();
        return page.locator('.news').allTextContents();
      };
      await expect.poll(read).toEqual([words]);
      await page.evaluate(() => document.fonts.ready);
      for (const [size, viewport] of Object.entries(sizes)) {
        await page.setViewportSize(viewport);
        await draw();
        const paints = await choices(page, groupOf(first, 'paint')).boundingBox();
        places[size] = { ...places[size], [words]: paints!.y };
      }
    };
    const answer = '**/api/v1/cars/*';
    const opened = async (route: (route: Route) => unknown) => {
      await page.unroute(answer);
      await page.route(answer, route);
      await page.goto(`${car}/configure`);
    };
    const asleep = (headers: Record<string, string>) => (route: Route) =>
      route.fulfill({
        status: 503,
        headers: { 'Content-Type': 'application/problem+json', ...headers },
        body: '{}',
      });

    // No answer at all: after 2 s the API is waking up, and after three minutes the page gives up.
    await opened(() => undefined);
    await says('Asking for the prices of today.');
    await page.clock.runFor(2_000);
    await says('Prices of the last update. The API is waking up.');
    await page.clock.runFor(180_000);
    await says('Prices of the last update. The API does not answer.');
    await opened(asleep({ 'Retry-After': '10' }));
    await says('Prices of the last update. The database is waking up.');
    await opened(asleep({}));
    await says('Prices of the last update. The database is off this month.');
    await opened((route) => route.abort());
    await says('Prices of the last update. Trying to reach the API.');
    await opened(async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'x-api-commit': 'd5b1c86' } });
    });
    await says('Prices of today, from version d5b1c86 of the API.');
    await opened((route) => route.continue());
    await says('These are the prices of today.');

    for (const [size, found] of Object.entries(places)) {
      const [first] = Object.values(found);
      expect(found, size).toEqual(Object.fromEntries(Object.keys(found).map((words) => [words, first])));
    }
  });

  // A click gives the option the focus as well, and the browser may scroll what gets the focus clear of the edges of
  // the list. Then another option lies under the mouse, and a double-click chooses that one too.
  for (const [press, device] of Object.entries({
    'a click': { viewport: laptop },
    'a tap on a phone': { viewport: phone, hasTouch: true, isMobile: true },
  })) {
    test.describe(press, () => {
      test.use(device);

      test('on an option leaves the list where it is', async ({ page, hasTouch }) => {
        await open(page, `${car}/configure`);

        const moved: string[] = [];
        for (const option of await page.locator('.choices label').all()) {
          for (const edge of ['top', 'bottom'] as const) {
            // The option lies whole at an edge of the list, and nothing has the focus.
            const before = await option.evaluate((element, edge) => {
              (document.activeElement as HTMLElement).blur();
              const list = element.closest('.choices')!;
              list.scrollTop += element.getBoundingClientRect()[edge] - list.getBoundingClientRect()[edge];
              return list.scrollTop;
            }, edge);
            const box = (await option.boundingBox())!;
            const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
            await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
            await expect(option.getByRole('radio')).toBeChecked();
            const after = await option.evaluate((element) => element.closest('.choices')!.scrollTop);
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

  // "Save" makes the line about the build appear, and its words change while the visitor waits for the database.
  test('the options and "Save" keep their place, whatever the page says about a saved build', async ({
    page,
    browserName,
  }) => {
    const sizes = { laptop, 'an iPad held upright': { width: 768, height: 954 }, phone };
    // Safari's engine asks for no such permission: there the click is enough.
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-write']);
    for (const [size, viewport] of Object.entries(sizes)) {
      await page.setViewportSize(viewport);
      await open(page, `${car}/configure`);
      const places = async () => [
        await choices(page, groupOf(first, 'paint')).boundingBox(),
        await save(page).boundingBox(),
      ];
      const before = await places();

      await saves(page, 'refused');
      await save(page).click();
      await expect(saved(page)).toContainText('This build cannot be saved.');
      expect(await places(), size).toEqual(before);

      await saves(page, 'saved');
      await save(page).click();
      const copy = page.getByRole('button', { name: 'Copy the link' });
      const close = page.getByRole('button', { name: 'Close' });
      const closed = await close.boundingBox();
      await copy.click();
      await expect(saved(page)).toContainText('Copied');
      expect(await places(), size).toEqual(before);
      expect(await close.boundingBox(), size).toEqual(closed);
    }
  });

  // 360 px is what most Android phones give a page, and 320 px what an iPhone 14 gives it at a zoom of 120%. The low
  // one is a small iPhone with the bars of its browser, and the last two lie on their side.
  test('in the configurator nothing leaves its box on a narrow phone, and the paints can be seen', async ({ page }) => {
    const whole = [phone, { width: 360, height: 640 }, { width: 344, height: 700 }];
    const low = [{ width: 375, height: 548 }, { width: 320, height: 568 }];
    const onTheirSide = [{ width: 640, height: 360 }, { width: 568, height: 320 }];
    const leaving = () =>
      page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const [panel, end, bar] = [box('.panel'), box('.panel > footer'), box('.controls')];
        const found: string[] = [];
        /** Within half a pixel, because the browser rounds. */
        const check = (words: string, inner: DOMRect, outer: DOMRect) => {
          const over = {
            left: outer.left - inner.left,
            right: inner.right - outer.right,
            top: outer.top - inner.top,
            bottom: inner.bottom - outer.bottom,
          };
          for (const [side, by] of Object.entries(over)) {
            if (by > 0.5) found.push(`${words}, by ${Math.round(by)} px at the ${side}`);
          }
        };
        for (const control of document.querySelectorAll('.controls :is(a, button)')) {
          check(`"${control.textContent!.trim()}" leaves the bar`, control.getBoundingClientRect(), bar);
        }
        for (const part of document.querySelectorAll('.panel > footer > *')) {
          check(`"${part.textContent!.trim()}" leaves the end of the panel`, part.getBoundingClientRect(), end);
        }
        check('the end of the panel leaves the panel', end, panel);
        const window = new DOMRect(0, 0, innerWidth, innerHeight);
        check('the bar leaves the window', bar, window);
        // A small screen shows a saved build over the picture, because its list of options has no room to give away.
        const saved = box('app-save-status');
        if (saved.height > 0) {
          check('the saved build leaves the window', saved, window);
          for (const part of document.querySelectorAll('app-save-status :is(p, a, button)')) {
            check(`"${part.textContent!.trim()}" leaves the saved build`, part.getBoundingClientRect(), saved);
          }
          // As on the live site, whose address is shorter than that of these tests.
          const link = document.querySelector('app-save-status a')!;
          link.textContent = link.textContent!.replace(/^localhost:\d+/, 'longhall.dev');
          const letters = document.createRange();
          letters.selectNodeContents(link);
          const rows = new Set([...letters.getClientRects()].map(({ top }) => Math.round(top))).size;
          if (rows !== 1) found.push(`"${link.textContent}" takes ${rows} rows`);
          for (const [name, other] of Object.entries({ panel, bar })) {
            const apart =
              saved.right <= other.left ||
              saved.left >= other.right ||
              saved.bottom <= other.top ||
              saved.top >= other.bottom;
            if (!apart) found.push(`the saved build lies on the ${name}`);
          }
        }
        // Upright the panel lies between the car and the bar, and is as high as they and the legal text allow.
        if (innerHeight > innerWidth) {
          if (panel.bottom > bar.top) found.push('the panel lies on the bar');
          check('the first paint leaves the list', box('.choices label'), box('.choices'));
        }
        return found;
      });

    for (const viewport of [...whole, ...low, ...onTheirSide]) {
      const size = `${viewport.width} × ${viewport.height}`;
      await page.setViewportSize(viewport);
      await open(page, `${car}/configure`);
      expect(await leaving(), size).toEqual([]);
      for (const answer of ['refused', 'saved'] as const) {
        await saves(page, answer);
        await save(page).click();
        const words = { refused: 'This build cannot be saved.', saved: 'Saved on 3 November 2026' }[answer];
        await expect(saved(page)).toContainText(words);
        expect(await leaving(), `${size}, ${answer}`).toEqual([]);
      }
      // In a low window the legal text goes below the edge, and not what the visitor came for.
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      if (!low.includes(viewport)) expect(scrolls, `${size} scrolls`).toBe(0);
    }
  });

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

  // With the spacing of WCAG 1.4.12 the words are a fifth longer. On a tablet the panel is only 307 px wide.
  test('the configurator never scrolls sideways, also with the text spacing that a reader may ask for', async ({
    page,
  }) => {
    await open(page, `${car}/configure`);
    for (const spacing of ['as it is', 'with more space']) {
      if (spacing !== 'as it is') {
        await page.addStyleTag({
          content: '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
        });
      }
      for (const width of [320, 390, 768, 800, 824, 1024, 1366]) {
        await page.setViewportSize({ width, height: width < 768 ? 664 : 954 });
        const wrong = await page.evaluate(() => {
          const list = document.querySelector('.choices')!;
          const found = list.scrollWidth > list.clientWidth ? ['the options scroll sideways'] : [];
          for (const name of ['.choices', '.panel > footer', '.controls']) {
            const frame = document.querySelector(name)!;
            const { left, right } = frame.getBoundingClientRect();
            for (const part of frame.querySelectorAll('label, button, a, dt, dd, p')) {
              const box = part.getBoundingClientRect();
              if (box.width > 1 && (box.left < left - 0.5 || box.right > right + 0.5)) {
                found.push(`"${part.textContent!.replace(/\s+/g, ' ').trim()}" leaves ${name}`);
              }
            }
          }
          return found;
        });
        expect(wrong, `${width} px, ${spacing}`).toEqual([]);
      }
    }
  });

  // At a zoom of 200% an iPhone 14 gives the page 195 px, and most Android phones 180. No page scrolls sideways, so
  // what lies beside the window can be neither read nor reached.
  test('nothing leaves an upright phone at its sides, also at a zoom of 200%', async ({ page }) => {
    const beside: string[] = [];
    for (const address of [...pages, '/garage']) {
      await open(page, address);
      for (const viewport of [{ width: 240, height: 426 }, { width: 195, height: 332 }, { width: 180, height: 320 }]) {
        await page.setViewportSize(viewport);
        const words = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('button, a, label, h1, h2, p, dt, dd')]
            .filter((part) => {
              const { width, left, right } = part.getBoundingClientRect();
              return width > 1 && (left < -0.5 || right > innerWidth + 0.5);
            })
            .map((part) => part.ariaLabel ?? part.innerText.replace(/\s+/g, ' ').slice(0, 30)),
        );
        beside.push(...words.map((name) => `${address} at ${viewport.width} px: ${name}`));
      }
    }
    expect(beside).toEqual([]);
  });

  // On a slow line it stands there for a while.
  test('the loading bar and its words touch nothing and leave no window, also below a notice', async ({ page }) => {
    // One car cannot come, and the hall and the others are on their way for ever.
    await page.route('**/models/**', () => undefined);
    await page.route(`**/models/${first.slug}/**`, (route) => route.abort());
    const loading = { 'The loading bar': 'app-loading-screen .bar', 'its words': 'app-loading-screen p' };
    const around = {
      // No car is fetched there before the hall has come.
      '/': { 'the button': 'app-entrance a.button', 'the line about the maker': 'app-entrance .maker' },
      '/hall': {
        'the bar on top': 'app-top-bar header',
        'the notice': 'app-showroom-canvas .notice',
        'the card': 'app-nearest-car article',
      },
    };
    const found: string[] = [];
    for (const [address, parts] of Object.entries(around)) {
      await open(page, address);
      await expect(page.locator('app-loading-screen p')).toContainText(' MB');
      await expect(page.getByRole('alert')).toHaveCount('the notice' in parts ? 1 : 0);
      for (const [width, height] of [
        ...[[390, 664], [320, 568], [568, 320], [400, 300]],
        ...[[240, 426], [195, 332], [180, 320]], // at a zoom of 200%
      ]) {
        await page.setViewportSize({ width, height });
        const wrong = await misplaced(page, { ...loading, ...parts }, height <= 512);
        found.push(...wrong.map((words) => `${address} at ${width} × ${height}: ${words}`));
      }
    }
    expect(found).toEqual([]);
  });

  // The names of all cars need a wide window. In a narrower one each car has a piece of the line, which says its name
  // under the mouse, and the card beside it names the car ahead.
  test('the names on the dial never touch or leave the window, and each car can be reached', async ({ page }) => {
    await open(page, '/hall');
    // The cars come with the catalogue file.
    const ways = page.locator('app-dial li a');
    await expect(ways).toHaveCount(cars.length);
    for (const width of [320, 344, 360, 390, 430, 568, 640, 768, 844, 1023, 1024, 1100, 1280, 1366, 1920]) {
      await page.setViewportSize({ width, height: 700 });
      const shown: { name: string; left: number; right: number }[] = [];
      const wrong: string[] = [];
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
            const visible = getComputedStyle(words).clipPath === 'none';
            return { name, visible, left, right, room: tops.some(free), window: innerWidth };
          });
        const { visible, room, name } = await read();
        if (visible) beside++;
        if (!room) wrong.push(`${name} has no 24 px to hit`);
        await way.hover();
        const under = await read();
        if (!under.visible) wrong.push(`${name} stays hidden under the mouse`);
        if (under.left < 0 || under.right > under.window) wrong.push(`${name} leaves the window`);
        shown.push(under);
      }
      for (const [k, { name, right }] of (beside > 0 ? shown : []).entries()) {
        const next = shown[k + 1];
        if (next && next.left - right < 8) wrong.push(`${name} touches ${next.name}`);
      }
      expect(wrong, `${width} px`).toEqual([]);
      // All of them stand there or none. On a wide screen all of them do, beside the card too.
      expect(width < 1280 ? [0, cars.length] : [cars.length], `${width} px`).toContain(beside);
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
  });

  // The lamps over the cars light the floor behind it. No point of the floor there is brighter than this colour.
  test('the last line stands out from the floor of the hall also where that is brightest', async ({ page }) => {
    await open(page, '/hall');
    await page.addStyleTag({
      content: `
        app-showroom-canvas { display: none !important }
        body { background: rgb(140, 118, 92) !important }
        footer * { color: transparent !important; text-decoration-color: transparent !important }`,
    });
    for (const [width, height] of [[390, 664], [320, 568], [430, 932], [768, 954], [1366, 650], [1920, 950]]) {
      await page.setViewportSize({ width, height });
      // A fifth of what lies behind them shines through the letters, which makes them brighter than this.
      const contrast = await contrastOver(page, page.locator('footer p'), [189, 190, 193]);
      expect(contrast, `${width} × ${height}`).toBeGreaterThan(4.5);
    }
  });
});

test.describe('the signs', () => {
  test.use({ viewport: laptop });

  test("the keyboard's ring is white, lies outside the orange mark of a choice, and is never cut", async ({
    page,
  }) => {
    await openWhole(page, `${car}/configure`);

    /** The ring around what has the focus: for an option that is the label around its radio button. */
    const ring = () =>
      page.evaluate(() => {
        const focused = document.activeElement;
        const shown = focused?.closest('label') ?? focused;
        if (!focused || !shown || focused === document.body) {
          return null;
        }
        const { outlineColor, outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(shown);
        const reach = parseFloat(outlineWidth) + parseFloat(outlineOffset);
        const box = shown.getBoundingClientRect();
        const list = shown.closest('.choices')?.getBoundingClientRect();
        // A shade of 24 px lies over the end of the list.
        const [top, bottom] = list ? [list.top, list.bottom - 24] : [0, innerHeight];
        // How far the mark of a chosen colour reaches out of it: "… 0px 0px 0px 4px". Other marks lie inside.
        const marks = [shown, ...shown.querySelectorAll('.color')].flatMap((part) =>
          [...getComputedStyle(part).boxShadow.matchAll(/ 0px 0px 0px (\d+)px(?! inset)/g)].map(
            ([, spread]) => Number(spread),
          ),
        );
        return {
          what: shown.textContent?.replace(/\s+/g, ' ').trim(),
          ring: `${outlineWidth} ${outlineStyle} ${outlineColor}`,
          gap: marks.length === 0 || parseFloat(outlineOffset) - Math.max(...marks) >= 2,
          whole:
            box.top - reach >= top &&
            box.bottom + reach <= bottom &&
            box.left - reach >= 0 &&
            box.right + reach <= innerWidth,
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

    // Down through the panel, the bar and the legal text, and back up again.
    const stops = [...(await walk('Tab')), ...(await walk('Shift+Tab'))];

    expect(stops.length).toBeGreaterThan(30);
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
      'Walk in': page.getByRole('button', { name: 'Walk in' }),
      'a name on the dial': page.locator('app-dial').getByRole('link', { name: cars.at(-1)!.name }),
      'one step on': page.getByRole('button', { name: 'Walk on' }),
      'the maker': inFooter(page, 'Christian Canlas'),
      Credits: inFooter(page, 'Credits'),
    }),
    [car]: (page) => ({
      Configure: page.getByRole('link', { name: 'Configure' }),
      'Next car': page.getByRole('link', { name: `Next car ${second.name}` }),
      'Back to the hall': page.getByRole('link', { name: 'Back to the hall' }),
      'a name on the dial': page.locator('app-dial').getByRole('link', { name: second.name }),
      About: inFooter(page, 'About'),
      Credits: inFooter(page, 'Credits'),
    }),
    // With other rims, so that "Standard options" has something to do.
    [`${car}/configure?o=${anotherOf(first, 'rims').code}`]: (page) => ({
      // Every colour, because the sign has to show on a dark one as well as on a light one.
      ...Object.fromEntries(
        optionsOf(first, 'paint')
          .filter(({ isDefault }) => !isDefault)
          .map((paint) => [paint.label, option(page, paint)]),
      ),
      'a finish': option(page, anotherOf(first, 'finish')),
      'a switch that is on': toggle(page, groupOf(first, 'headlights')),
      'Standard options': page.getByRole('button', { name: 'Standard options' }),
      'the source of the figures': page.getByRole('region', { name: 'Specifications' }).getByRole('link').first(),
      Save: save(page),
      'a view': viewButton(page, first.views[1]),
      'the chosen view': viewButton(page, first.views[0]),
      'Next car': page.getByRole('link', { name: 'Next car' }),
      'Back to the car': page.getByRole('link', { name: 'Back to the car' }),
    }),
    [`${car}/configure`]: (page) => ({
      'the short link': saved(page).getByRole('link'),
      Copy: page.getByRole('button', { name: 'Copy the link' }),
      Close: page.getByRole('button', { name: 'Close' }),
    }),
    '/about': (page) => ({
      'to the hall': inTheBar(page, 'link', 'Longhall, to the hall'),
      'another paint': paintByName(page, anotherOf(first, 'paint')),
      'the main button': page.getByRole('link', { name: 'Write to me on GitHub' }),
      'the case study': page.getByRole('link', { name: 'Read the case study' }),
      'what inspired it': page.getByRole('link', { name: 'Bayline' }),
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
    [car]: (page) => ({ 'no car before the first': page.getByRole('link', { name: 'Previous car' }) }),
    [`${car}/configure`]: (page) => ({
      'the chosen colour': option(page, standardOf(first, 'paint')),
      'the chosen finish': option(page, standardOf(first, 'finish')),
      'Standard options': page.getByRole('button', { name: 'Standard options' }),
      'a build that is saved': save(page),
      'no car before the first': page.getByRole('link', { name: 'Previous car' }),
    }),
  });

  /** How a control and its parts look, as far as a mouse can change it. */
  const look = (target: Locator) =>
    target.evaluate((element) =>
      [element, ...element.querySelectorAll('*')].map((part) => {
        const { borderColor, backgroundColor, boxShadow, color, textDecoration } = getComputedStyle(part);
        return [borderColor, backgroundColor, boxShadow, color, textDecoration].join(' | ');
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
      for (const address of ['/garage', '/cars/nothing', '/cars/nothing/configure', shortLink]) {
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

  test('what is chosen stays orange under the mouse', async ({ page }) => {
    await open(page, `${car}/configure`);

    const view = viewButton(page, first.views[0]);
    await view.hover();
    await expect(view).toHaveCSS('border-color', orange);
    const headlights = toggle(page, groupOf(first, 'headlights'));
    await headlights.hover();
    await expect(headlights.locator('.track')).toHaveCSS('border-color', orange);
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
      for (const address of ['/', '/hall', car, `${car}/configure`, '/about', '/credits', '/garage']) {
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

          // Every control has an edge that differs from the ground, or it is a word with a line under it.
          const controls = '.button:not(.quiet), .segments, .swatches .color, [role="switch"] .track, #settings, #cars';
          for (const control of document.querySelectorAll(controls)) {
            if (!control.checkVisibility()) continue;
            const { borderTopWidth, borderTopColor } = getComputedStyle(control);
            if (parseFloat(borderTopWidth) < 1 || !isThere(borderTopColor)) found.push(`${nameOf(control)} has no edge`);
          }
          // What is chosen looks different from what is not, and so does what has nothing to do.
          const look = (element: Element) => {
            const { color, backgroundColor, borderTopColor, boxShadow, forcedColorAdjust } = getComputedStyle(element);
            return [color, backgroundColor, borderTopColor, forcedColorAdjust === 'none' ? boxShadow : ''].join(' | ');
          };
          const pairs = [
            ['.swatches :checked ~ .color', '.swatches :not(:checked) ~ .color'],
            ['.segments label:has(:checked)', '.segments label:not(:has(:checked))'],
            ['.controls [aria-pressed="true"]', '.controls [aria-pressed="false"]'],
            ['.neighbours [aria-disabled]', '.neighbours .button:not([aria-disabled])'],
          ];
          for (const [chosen, other] of pairs) {
            const [one, two] = [document.querySelector(chosen), document.querySelector(other)];
            // The colour of a paint is no sign of a choice.
            const signs = (element: Element) =>
              element.matches('.color') ? getComputedStyle(element).boxShadow : look(element);
            if (one && two && signs(one) === signs(two)) found.push(`${chosen} looks like ${other}`);
          }
          // A switch says with its knob whether it is on.
          for (const track of document.querySelectorAll('[role="switch"] .track')) {
            const knob = getComputedStyle(track, '::after').backgroundColor;
            if (track.checkVisibility() && knob === getComputedStyle(track).backgroundColor) {
              found.push('a switch has no knob');
            }
          }
          // The browser lays a plate under every word there. Those under the hidden digits of the rolling number would
          // cover the digits beside them.
          const digits = document.querySelector('app-rolling-counter .strip');
          if (digits && getComputedStyle(digits).forcedColorAdjust !== 'none') found.push('the number is cut');
          // Orange is a colour of the page, and none of that mode.
          const chosen = 'label:has(:checked), :checked ~ .color, [aria-pressed="true"]';
          for (const one of document.querySelectorAll(chosen)) {
            if (getComputedStyle(one).boxShadow.includes('255, 122, 61')) found.push(`${nameOf(one)} is orange`);
          }
          // A paint keeps its colour, or all of them would look alike.
          for (const paint of document.querySelectorAll<HTMLElement>('.swatches .color, .dot')) {
            if (getComputedStyle(paint).backgroundColor !== paint.style.backgroundColor) {
              found.push(`${nameOf(paint)} lost its colour`);
            }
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
    await page.route('**/models/**', (route) => route.abort());
    await saves(page, 'saved');

    for (const [address, controls] of Object.entries(reacts())) {
      await openWhole(page, address);
      expect(await changing(page, controls(page)), address).toEqual([]);
    }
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
});
