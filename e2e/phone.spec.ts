import { devices, expect, Locator, Page } from '@playwright/test';
import { anotherOf, cars, groupOf, Option, totalOf, viewOf } from './catalogue';
import {
  arrival,
  asleep,
  choices,
  option,
  save,
  saved,
  showroom,
  standsAt,
  test,
  total,
  viewButton,
  withOnly,
} from './showroom';

/** An iPhone 14 as Brave shows a page on it: upright, and on its side, where it keeps the page clear of the notch. */
const upright = { width: 390, height: 664 };
const onItsSide = { width: 750, height: 331 };
test.use({ viewport: upright, isMobile: true, hasTouch: true });

const [first] = cars;
const car = `/cars/${first.slug}`;
/** The cars with the shortest and with the longest name. */
const byName = [...cars].sort((one, other) => one.name.length - other.name.length);
const [short, long] = [byName[0], byName.at(-1)!].map(({ slug }) => `/cars/${slug}`);
const sizeOf = ({ width, height }: { width: number; height: number }) => `${width} × ${height}`;
/** What a browser leaves the page on every phone that Playwright knows, held upright, from 340 px of width on. */
const phones = new Map(
  Object.values(devices)
    .filter(({ isMobile, viewport: { width, height } }) => isMobile && width >= 340 && width < 500 && width < height)
    .map(({ viewport }) => [sizeOf(viewport), viewport]),
);

/** Where an element lies in the window, in whole pixels. */
const edges = (target: Locator) =>
  target.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left: Math.round(left), right: Math.round(right), top: Math.round(top), bottom: Math.round(bottom) };
  });
/** How far the page is scrolled, and how far it could be. */
const scrolled = (page: Page) =>
  page.evaluate(() => ({ by: scrollY, most: document.documentElement.scrollHeight - innerHeight }));

type Point = [x: number, y: number];

const isSafari = (page: Page) => page.context().browser()?.browserType().name() === 'webkit';

/**
 * A finger that goes from one point to another, as a touch screen reports it, and stays there until it lets go. In
 * Safari's engine Playwright's fingers can only tap, so there it is the mouse.
 */
async function hold(page: Page, from: Point, to: Point): Promise<() => Promise<void>> {
  if (isSafari(page)) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
    return () => page.mouse.up();
  }
  const screen = await page.context().newCDPSession(page);
  const at = (share: number) => [
    { x: from[0] + (to[0] - from[0]) * share, y: from[1] + (to[1] - from[1]) * share },
  ];
  await screen.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let step = 1; step <= 8; step++) {
    await screen.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 8) });
  }
  // It rests before it lets go, or a list would fly on.
  await page.waitForTimeout(150);
  await screen.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(1) });
  return async () => {
    await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await screen.detach();
  };
}

/** The same, but it lets go at once. */
async function swipe(page: Page, from: Point, to: Point): Promise<void> {
  const letGo = await hold(page, from, to);
  await letGo();
}

const handle = (page: Page) => page.getByRole('button', { name: 'Options', exact: true });
const paints = (page: Page) => choices(page, groupOf(first, 'paint'));

test.describe('without the hall', () => {
  test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

  test('upright, the card of a car and the configurator are sheets as wide as the phone, down to its edge', async ({
    page,
  }) => {
    for (const size of [upright, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size);
      for (const [address, sheet] of [[car, '.sheet'], [`${car}/configure`, 'app-sheet']]) {
        await page.goto(address);
        const { top, ...rest } = await edges(page.locator(sheet));

        const which = `${address} at ${sizeOf(size)}`;
        expect(rest, which).toEqual({ left: 0, right: size.width, bottom: size.height });
        // The car keeps the top of the screen, and the page does not scroll.
        expect(top, which).toBeGreaterThanOrEqual(Math.floor(size.height * 0.4));
        expect(await scrolled(page), which).toEqual({ by: 0, most: 0 });
      }
    }
  });

  test('the words of the card stay in it and never lie on one another, for a short name and a long one', async ({
    page,
  }) => {
    const wrong: string[] = [];
    for (const size of [upright, { width: 320, height: 568 }, onItsSide, { width: 568, height: 320 }]) {
      await page.setViewportSize(size);
      for (const address of [short, long]) {
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const found = await page.evaluate(() => {
          /** Where its letters are, and not the space that it could fill. The rolling number hides most of its digits. */
          const letters = (element: Element) => {
            const number = element.querySelector('app-rolling-counter');
            if (number) return [number.getBoundingClientRect()];
            const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const boxes: DOMRect[] = [];
            const range = document.createRange();
            while (words.nextNode()) {
              range.selectNodeContents(words.currentNode);
              boxes.push(...range.getClientRects());
            }
            // The typeface keeps some air above and below its letters, which may lie on other air.
            return boxes
              .filter(({ width, height }) => width > 1 && height > 1)
              .map(({ x, y, width, height }) => new DOMRect(x, y + height * 0.15, width, height * 0.7));
          };
          const parts = ['.car-year', '.car-make', 'h1', '.power', '.card dt', '.card dd', '.configure', '.back']
            .flatMap((name) => [...document.querySelectorAll(name)].map((element) => ({ name, element })))
            .map((part) => ({ ...part, boxes: letters(part.element) }));
          const card = document.querySelector('.card')!.getBoundingClientRect();
          const outside = parts
            .filter(({ boxes }) => boxes.some(({ left, right }) => left < card.left || right > card.right))
            .map(({ name }) => `${name} outside the card`);
          const onOneAnother = parts.flatMap((one, k) =>
            parts
              .slice(k + 1)
              .filter(({ element }) => !one.element.contains(element) && !element.contains(one.element))
              .filter(({ boxes }) =>
                boxes.some((a) =>
                  one.boxes.some(
                    (b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1,
                  ),
                ),
              )
              .map(({ name }) => `${one.name} and ${name}`),
          );
          return [...outside, ...onOneAnother];
        });
        wrong.push(...found.map((what) => `${what} on ${address} at ${sizeOf(size)}`));
      }
    }
    expect(wrong).toEqual([]);
  });

  test('on its side, the card of a car lies beside the car, and the page does not scroll', async ({ page }) => {
    for (const size of [onItsSide, { width: 667, height: 331 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      await page.goto(long);

      const card = await edges(page.locator('.card'));
      const dial = await edges(page.locator('app-dial'));
      const legal = await edges(page.locator('footer'));
      expect(card.left, sizeOf(size)).toBeGreaterThan(size.width / 2);
      expect(card.top, sizeOf(size)).toBeGreaterThanOrEqual(0);
      expect(card.bottom, sizeOf(size)).toBeLessThanOrEqual(legal.top);
      expect(dial.right, sizeOf(size)).toBeLessThanOrEqual(card.left);
      expect(await scrolled(page), sizeOf(size)).toEqual({ by: 0, most: 0 });
    }
  });

  // Safari's engine pulls a page along with the finger and lets it spring back, even one that has nowhere to scroll.
  test('a page over the hall does not spring back under a finger, and a page of text does', async ({ page }) => {
    const spring = () => page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY);
    await page.goto(`${car}/configure`);
    await expect.poll(spring).toBe('none');
    await page.goto('/credits');
    await expect.poll(spring).toBe('auto');
  });

  test('the handle folds the options away and brings them back: with a tap, a pull and the keyboard', async ({
    page,
  }) => {
    await page.goto(`${car}/configure`);
    const always = [total(page), save(page), viewButton(page, first.views.at(-1)!)];
    const isOpen = async () => {
      await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
      await expect(paints(page)).toBeInViewport();
      for (const part of always) await expect(part).toBeInViewport({ ratio: 1 });
    };
    const isFolded = async () => {
      await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(paints(page)).toBeHidden();
      for (const part of always) await expect(part).toBeInViewport({ ratio: 1 });
    };
    const pull = async (by: number) => {
      // It takes the handle where it stands, and not where it was on its way.
      await expect.poll(() => page.locator('app-sheet').evaluate((sheet) => sheet.getAnimations().length)).toBe(0);
      const { left, right, top, bottom } = await edges(handle(page));
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      await swipe(page, [x, y], [x, y + by]);
    };
    await isOpen();
    const { top } = await edges(page.locator('app-sheet'));

    await handle(page).tap();
    await isFolded();
    await pull(-120);
    await isOpen();
    await pull(120);
    await isFolded();
    await handle(page).press('Enter');
    await isOpen();
    // It glides, and ends where it was.
    await expect.poll(async () => (await edges(page.locator('app-sheet'))).top).toBe(top);
    expect(await scrolled(page)).toEqual({ by: 0, most: 0 });
  });

  // With its name and its price under each colour the list needs room.
  test('upright, the way back, the views and the neighbouring cars share one row, and the options get the room', async ({
    page,
  }) => {
    await page.goto(`${car}/configure`);
    await expect(paints(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const size of [upright, { width: 375, height: 548 }, { width: 360, height: 640 }, { width: 344, height: 700 }]) {
      await page.setViewportSize(size);
      const controls = await page.locator('.controls :is(a, button)').evaluateAll((all) =>
        all.map((each) => {
          const { top, width, height } = each.getBoundingClientRect();
          return { middle: Math.round(top + height / 2), width, height };
        }),
      );
      expect(new Set(controls.map(({ middle }) => middle)).size, sizeOf(size)).toBe(1);
      // One finger hits one of them, and not its neighbour.
      expect(Math.min(...controls.map(({ width }) => width)), sizeOf(size)).toBeGreaterThanOrEqual(26);
      expect(Math.min(...controls.map(({ height }) => height)), sizeOf(size)).toBeGreaterThanOrEqual(40);
    }
    await page.setViewportSize(upright);
    const list = await edges(page.locator('.choices'));
    expect(list.bottom - list.top).toBeGreaterThanOrEqual(230);
  });

  // A list that ends between two groups looks finished, and nobody looks for the rest of it.
  test('on every phone the lower edge of the list cuts a group in two, so that one sees that it goes on', async ({
    page,
  }) => {
    await page.goto(`${car}/configure`);
    await expect(paints(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const looksFinished: string[] = [];
    for (const [name, size] of phones) {
      await page.setViewportSize(size);
      const cuts = await page.evaluate(() => {
        const edge = document.querySelector('.choices')!.getBoundingClientRect().bottom;
        const groups = document.querySelectorAll('.choices > :is(app-swatch-group, app-segmented-control, app-toggle)');
        return [...groups].some((group) => {
          const { top, bottom } = group.getBoundingClientRect();
          return edge - top >= 12 && bottom - edge >= 8;
        });
      });
      if (!cuts) looksFinished.push(name);
    }
    expect(looksFinished).toEqual([]);
  });

  // The card of a save lies over the picture, so a shade that hung on it would lie on the car.
  test('upright, a shade lies over the end of the list, also while the card of a save is open', async ({ page }) => {
    await page.route('**/api/v1/builds/*', (route) => route.fulfill(asleep));
    /** How far the shade reaches up from the lower edge of the list, by the part of the panel that it hangs on. */
    const shades = () =>
      page.evaluate(() => {
        const edge = document.querySelector('.choices')!.getBoundingClientRect().bottom;
        return ['app-save-status', '.panel > footer'].flatMap((name) => {
          const part = document.querySelector(name)!;
          const { content, height } = getComputedStyle(part, '::before');
          return content === 'none' ? [] : [{ height, isAtTheEdge: Math.abs(part.getBoundingClientRect().top - edge) < 1 }];
        });
      });
    await page.goto(`${car}/configure`);
    await expect(paints(page)).toBeVisible();
    expect(await shades()).toEqual([{ height: '24px', isAtTheEdge: true }]);

    await save(page).tap();
    await expect(saved(page).getByRole('link')).toBeInViewport({ ratio: 1 });
    expect(await shades()).toEqual([{ height: '24px', isAtTheEdge: true }]);

    // Nothing is left to lie on.
    await handle(page).tap();
    await expect(paints(page)).toBeHidden();
    expect(await shades()).toEqual([]);
  });

  test('upright, the line about the prices shows only while they are not those of today, and lies above the sheet', async ({
    page,
  }) => {
    const news = page.locator('.news');
    /** Only a screen reader finds a line of one pixel. */
    const isSeen = async () => (await edges(news)).right - (await edges(news)).left > 1;
    await page.goto(`${car}/configure`);
    await expect(news).toHaveText(/^(These are the prices|Prices) of today/);
    await page.evaluate(() => document.fonts.ready);
    expect(await isSeen()).toBe(false);
    const { top } = await edges(paints(page));

    await page.route('**/api/v1/cars/*', (route) => route.abort());
    await page.goto(`${car}/configure`);
    await expect(news).toHaveText('Prices of the last update. Trying to reach the API.');
    await page.evaluate(() => document.fonts.ready);
    expect(await isSeen()).toBe(true);
    expect((await edges(news)).bottom).toBeLessThanOrEqual((await edges(page.locator('app-sheet'))).top);
    expect((await edges(paints(page))).top).toBe(top);

    // The card of a save says the same about itself, and takes the place of the line.
    await page.route('**/api/v1/builds/*', (route) => route.fulfill(asleep));
    await save(page).tap();
    await expect(saved(page).getByRole('link')).toBeInViewport({ ratio: 1 });
    expect(await isSeen()).toBe(false);
  });

  test('the card of a save stays above the sheet while a finger pulls it down and up again', async ({ page }) => {
    await page.route('**/api/v1/builds/*', (route) => route.fulfill(asleep));
    await page.goto(`${car}/configure`);
    await save(page).tap();
    const link = saved(page).getByRole('link', { name: 'The long link works now' });
    await expect(link).toBeInViewport({ ratio: 1 });
    const { left, right, top, bottom } = await edges(handle(page));
    const taken: Point = [(left + right) / 2, (top + bottom) / 2];
    const below = await edges(total(page));

    for (const by of [60, 200, 500]) {
      const letGo = await hold(page, taken, [taken[0], Math.min(taken[1] + by, upright.height - 5)]);
      await expect.poll(async () => (await edges(handle(page))).top, `${by} px down`).toBeGreaterThan(top);
      await expect(link, `${by} px down`).toBeInViewport({ ratio: 1, timeout: 500 });
      const card = await edges(saved(page));
      expect(card.bottom, `${by} px down`).toBeLessThan((await edges(handle(page))).top);
      // Only the list gives way: what lies below it stands still, and the page gets no longer.
      expect(await edges(total(page)), `${by} px down`).toEqual(below);
      expect(await scrolled(page), `${by} px down`).toEqual({ by: 0, most: 0 });
      await letGo();
      await handle(page).tap();
      await expect.poll(async () => (await edges(handle(page))).top).toBe(top);
    }
  });

  test('"Try again" lies clear of every panel, on every page and screen', async ({ page }) => {
    const hidden: string[] = [];
    for (const size of [upright, { width: 375, height: 548 }, onItsSide, { width: 1366, height: 650 }]) {
      await page.setViewportSize(size);
      for (const address of ['/hall', car, `${car}/configure`]) {
        await page.goto(address);
        const again = page.getByRole('region', { name: 'Showroom' }).getByRole('button', { name: 'Try again' });
        await expect(again).toBeVisible();
        const free = await again.evaluate((button) => {
          const { left, right, top, bottom } = button.getBoundingClientRect();
          return [[left + 2, top + 2], [right - 2, top + 2], [left + 2, bottom - 2], [right - 2, bottom - 2]].every(
            ([x, y]) => document.elementFromPoint(x, y) === button,
          );
        });
        if (!free) hidden.push(`${address} at ${sizeOf(size)}`);
      }
    }
    expect(hidden).toEqual([]);
  });
});

test.describe('in a window so low that the page can scroll', () => {
  test.use({ viewport: { width: 320, height: 380 } });

  test('a finger on the picture turns the car, and the page stays where it is', async ({ page }) => {
    test.skip(isSafari(page), "In Safari's engine Playwright's fingers can only tap, and a mouse scrolls no page.");
    await withOnly(page, cars.slice(0, 1));
    await page.goto(`${car}/configure?quality=low`);
    const { eye } = await arrival(page);
    expect((await scrolled(page)).most).toBeGreaterThan(0);

    await swipe(page, [220, 130], [120, 30]);

    await expect.poll(async () => (await showroom(page))?.eye).not.toEqual(eye);
    expect((await scrolled(page)).by).toBe(0);
  });
});

test('the hall says to swipe, until a finger has led on to the first car', async ({ page }) => {
  const line = page.getByText('Swipe to walk through the hall');
  await withOnly(page, cars.slice(0, 1));
  await page.goto('/hall?quality=low');
  await arrival(page);
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Scroll, drag or press')).toBeHidden();

  await swipe(page, [300, 400], [240, 400]);

  await expect(line).toHaveCount(0);
  await standsAt(page, { at: 'hall', position: 1 });
});

test('the folded sheet gives the car more room, and the camera takes it', async ({ page }) => {
  await withOnly(page, cars.slice(0, 1));
  await page.goto(`${car}/configure?quality=low`);
  await arrival(page);
  /** The part of the screen above the sheet, and the part that the camera keeps for the car. */
  const rooms = async () => ({
    free: (await edges(page.locator('app-sheet'))).top,
    forTheCar: upright.height - ((await showroom(page))?.covered.bottom ?? 0),
  });
  const open = Math.ceil(upright.height * 0.4);
  await expect.poll(rooms).toEqual({ free: open, forTheCar: open });

  await handle(page).tap();

  await expect
    .poll(async () => {
      const { free, forTheCar } = await rooms();
      return free > upright.height * 0.6 && forTheCar === free;
    })
    .toBe(true);
});

test('a whole configuration and its save take taps alone, all within reach of the thumb of one hand', async ({
  page,
}) => {
  await withOnly(page, cars.slice(0, 1));
  await page.goto(`${car}?quality=low`);
  await arrival(page);
  const isWithinReach = async (target: Locator) => {
    const { top, bottom } = await edges(target);
    return top >= upright.height * 0.4 && bottom <= upright.height;
  };
  const tap = async (target: Locator) => {
    expect(await isWithinReach(target)).toBe(true);
    await target.tap();
  };
  /** What the list does not show yet comes with strokes of the thumb, in Safari's engine by itself. */
  const choose = async (each: Option) => {
    const scroller = page.locator('.choices');
    const list = await edges(scroller);
    const missing = async () => (await edges(option(page, each))).bottom - list.bottom;
    for (let strokes = 0; strokes < 6 && (await missing()) > 0; strokes++) {
      const by = Math.min((await missing()) + 24, list.bottom - list.top - 20);
      if (isSafari(page)) await scroller.evaluate((element, way) => element.scrollBy(0, way), by);
      else await swipe(page, [195, list.bottom - 10], [195, list.bottom - 10 - by]);
    }
    await tap(option(page, each));
  };

  await tap(page.getByRole('link', { name: 'Configure' }));
  await standsAt(page, { at: 'configure' });
  const chosen = ['paint', 'finish', 'rims'].map((group) => anotherOf(first, group));
  for (const each of chosen) await choose(each);
  await tap(viewButton(page, viewOf(first, 'side')));
  await standsAt(page, { at: 'configure', view: { code: 'side' } });
  await expect(total(page)).toHaveText(`Total ${totalOf(first, ...chosen)}`);
  await tap(save(page));

  await expect(saved(page)).toContainText(`at ${totalOf(first, ...chosen)}.`);
  await expect(saved(page).getByRole('link', { name: /\/b\// })).toBeVisible();
});
