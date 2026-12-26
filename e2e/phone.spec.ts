import { devices, expect, Locator, Page } from '@playwright/test';
import { anotherOf, cars, groupOf, totalOf, viewOf } from './catalogue';
import {
  arrival,
  atRest,
  option,
  showroom,
  standsAt,
  tab,
  test,
  toggle,
  total,
  viewButton,
  withOnly,
  withoutModels,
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

/** Two fingers at both sides of a point, which spread from so many pixels apart to so many. */
async function spread(page: Page, [x, y]: Point, from: number, to: number): Promise<void> {
  const screen = await page.context().newCDPSession(page);
  const at = (apart: number) => [{ x: x - apart / 2, y, id: 1 }, { x: x + apart / 2, y, id: 2 }];
  await screen.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let step = 1; step <= 8; step++) {
    await screen.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(from + ((to - from) * step) / 8),
    });
  }
  await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await screen.detach();
}

const panel = (page: Page) => page.locator('.panel');
/** What of the panel scrolls, when it does. */
const inside = (page: Page) => page.locator('.panel .inside');
/** The three parts of the options, each with a tab of its own on an upright phone. */
const parts = ['paint', 'wheels', 'light'];
const everyTab = [car, ...parts.map((part) => `${car}/configure?part=${part}`)];

test.describe('without the hall', () => {
  test.beforeEach(({ page }) => page.route('**/models/**', (route) => route.abort()));

  test('upright, a car has one panel below its picture, as wide as the phone and the same on every tab', async ({
    page,
  }) => {
    for (const size of [upright, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size);
      const tops = new Set<number>();
      for (const address of everyTab) {
        await page.goto(address);
        const { top, ...rest } = await edges(panel(page));
        const lastLine = await edges(page.locator('body footer.line'));

        const which = `${address} at ${sizeOf(size)}`;
        expect(rest, which).toEqual({ left: 0, right: size.width, bottom: lastLine.top });
        expect(lastLine.bottom, which).toBe(size.height);
        // The car keeps nearly half of the screen with the bar, and the page does not scroll.
        expect(top, which).toBeGreaterThanOrEqual(Math.floor(size.height * 0.49));
        expect(await scrolled(page), which).toEqual({ by: 0, most: 0 });
        tops.add(top);
      }
      expect(tops.size, sizeOf(size)).toBe(1);
    }
  });

  // What one does not see, nobody looks for. So the tabs name the three parts, and each fits below the car.
  test('on every phone held upright each part of the options shows whole, without scrolling', async ({ page }) => {
    const cut: string[] = [];
    for (const slug of [short, long]) {
      for (const part of parts) {
        await page.goto(`${slug}/configure?part=${part}`);
        await expect(page.locator('app-car-options .open')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        for (const [name, size] of phones) {
          await page.setViewportSize(size);
          const hidden = await inside(page).evaluate((element) => element.scrollHeight - element.clientHeight);
          if (hidden > 0) cut.push(`${slug}, ${part} at ${name}: ${hidden} px`);
        }
      }
    }
    expect(cut).toEqual([]);
  });

  // A last paint alone in a second row would look like a group of its own. Each car has another fifth paint.
  test('the paints of every car stand in one row, with whole words and prices below their colours', async ({ page }) => {
    const wrong: string[] = [];
    for (const { slug } of cars) {
      await page.goto(`/cars/${slug}/configure`);
      const paints = page.getByRole('radiogroup', { name: 'Paint' });
      await expect(paints).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const size of [...phones.values(), { width: 320, height: 568 }, onItsSide]) {
        await page.setViewportSize(size);
        const found = await paints.evaluate((group) => {
          const all = (selector: string) => [...group.querySelectorAll(selector)];
          const rows = new Set(all('label').map((tile) => Math.round(tile.getBoundingClientRect().top))).size;
          const broken = all('.name').flatMap((name) => {
            const text = name.firstChild as Text;
            const range = document.createRange();
            return [...text.data.matchAll(/\S+/g)].map(({ 0: word, index }) => {
              range.setStart(text, index);
              range.setEnd(text, index + word.length);
              return range.getClientRects().length > 1 ? `${word} is broken` : '';
            });
          });
          const wide = all('.price').map((price) => (price.scrollWidth > price.clientWidth ? `${price.textContent}` : ''));
          return [rows > 1 ? `${rows} rows` : '', ...broken, ...wide].filter(Boolean);
        });
        wrong.push(...found.map((what) => `${what} of ${slug} at ${sizeOf(size)}`));
      }
    }
    expect(wrong).toEqual([]);
  });

  test('the words of the panel stay in it and never lie on one another, for a short name and a long one', async ({
    page,
  }) => {
    const wrong: string[] = [];
    for (const size of [upright, { width: 320, height: 568 }, onItsSide, { width: 568, height: 320 }]) {
      await page.setViewportSize(size);
      for (const slug of [short, long]) {
        for (const address of [slug, ...parts.map((part) => `${slug}/configure?part=${part}`)]) {
          await page.goto(address);
          await expect(panel(page)).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const found = await page.evaluate(() => {
            /** Words that only a screen reader finds are a point of 1 px on the screen. */
            const isHidden = (element: Element | null): boolean =>
              !!element && (getComputedStyle(element).clipPath !== 'none' || isHidden(element.parentElement));
            /** Where its letters are, and not the space that it could fill. */
            const letters = (element: Element) => {
              const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
              const boxes: DOMRect[] = [];
              const range = document.createRange();
              while (words.nextNode()) {
                const around = words.currentNode.parentElement!;
                if (!around.checkVisibility() || isHidden(around)) continue;
                range.selectNodeContents(words.currentNode);
                boxes.push(...range.getClientRects());
              }
              // The typeface keeps some air above and below its letters, which may lie on other air.
              return boxes
                .filter(({ width, height }) => width > 1 && height > 1)
                .map(({ x, y, width, height }) => new DOMRect(x, y + height * 0.15, width, height * 0.7));
            };
            const { left, right } = document.querySelector('.panel')!.getBoundingClientRect();
            // What scrolls goes below the tabs and the total, so only parts of the same piece are compared.
            const pieces = {
              tabs: '.tabs a',
              inside: '.inside :is(h1, h2, .story, dt, dd, .sources, label .name, label .price, [role=switch] .name)',
              foot: 'app-car-foot :is(strong, .sum, button, a)',
            };
            return Object.entries(pieces).flatMap(([piece, selector]) => {
              const found = [...document.querySelectorAll(`.panel ${selector}`)].map((element) => ({
                element,
                name: `"${element.textContent!.replace(/\s+/g, ' ').trim().slice(0, 24)}"`,
                boxes: letters(element),
              }));
              const outside = found
                .filter(({ boxes }) => boxes.some((box) => box.left < left || box.right > right))
                .map(({ name }) => `${name} leaves the panel`);
              const onOneAnother = found.flatMap((one, k) =>
                found
                  .slice(k + 1)
                  .filter(({ element }) => !one.element.contains(element) && !element.contains(one.element))
                  .filter(({ boxes }) =>
                    boxes.some((a) =>
                      one.boxes.some(
                        (b) =>
                          a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1,
                      ),
                    ),
                  )
                  .map(({ name }) => `${one.name} and ${name} in the ${piece}`),
              );
              return [...outside, ...onOneAnother];
            });
          });
          wrong.push(...found.map((what) => `${what} on ${address} at ${sizeOf(size)}`));
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  // The story of a car is longer than the panel, and its last line can end just where the panel does.
  test('what is longer than the panel fades out at its lower edge, until one has scrolled to its end', async ({ page }) => {
    await page.setViewportSize(upright);
    await page.goto(car);
    const canFade = await page.evaluate(() => CSS.supports('animation-timeline: scroll()'));
    test.skip(!canFade, 'This engine has no animations that follow a scroll, and shows no shade.');
    const shade = () => inside(page).evaluate((element) => Number(getComputedStyle(element, '::after').opacity));

    await expect.poll(shade).toBe(1);
    await inside(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect.poll(shade).toBe(0);

    // A part of the options fits, and nothing goes on below it.
    await tab(page, 'Wheels').click();
    await expect.poll(shade).toBe(0);
  });

  test('on its side, the panel lies beside the car, which stays with its views while the panel scrolls', async ({
    page,
  }) => {
    for (const size of [onItsSide, { width: 667, height: 331 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      await page.goto(`${long}/configure`);
      const views = page.getByRole('group', { name: 'Views' });
      const before = await edges(views);
      const beside = await edges(panel(page));
      expect(beside.left, sizeOf(size)).toBeGreaterThan(size.width / 2);
      expect(beside.right, sizeOf(size)).toBe(size.width);
      expect(before.right, sizeOf(size)).toBeLessThanOrEqual(beside.left);
      expect(before.bottom, sizeOf(size)).toBeLessThanOrEqual(size.height);

      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

      expect((await scrolled(page)).by, sizeOf(size)).toBeGreaterThan(0);
      expect(await edges(views), sizeOf(size)).toEqual(before);
      await expect(total(page), sizeOf(size)).toBeInViewport({ ratio: 1 });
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

  // A fingertip covers about 44 px. A word in a sentence is as high as its line, and the quiet links of the last line
  // have at least the 24 px of WCAG 2.5.8.
  test('whatever a finger can press is as large as its tip, on every page of a phone and a tablet', async ({ page }) => {
    await withoutModels(page);
    const small: string[] = [];
    for (const size of [upright, { width: 320, height: 568 }, onItsSide, { width: 768, height: 1024 }]) {
      await page.setViewportSize(size);
      for (const address of ['/', '/hall', ...everyTab, '/about', '/about/rows', '/credits', '/garage']) {
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
        await page.evaluate(() => document.fonts.ready);
        // On the picture of a car: the buttons that turn it, and the way to a choice that does not show.
        const turn = page.getByRole('button', { name: 'Turn and zoom', exact: true });
        if (await turn.isVisible()) await turn.click();
        const tailLights = toggle(page, groupOf(first, 'taillights'));
        if (await tailLights.isVisible()) {
          await tailLights.click();
          await expect(page.getByRole('button', { name: 'See the rear' })).toBeVisible();
        }
        // The menus are the same on every page.
        for (const menu of address === '/hall' ? ['', 'cars', 'settings'] : ['']) {
          if (menu) await page.locator(`[popovertarget=${menu}]`).click();
          const found = await page.evaluate((menu) => {
            const within = menu ? document.getElementById(menu)! : document;
            return [...within.querySelectorAll('a, button, label, summary, input:not(label *)')]
              .filter((part) => part.checkVisibility() && getComputedStyle(part).display !== 'inline')
              .map((part) => ({ part, box: part.getBoundingClientRect() }))
              .filter(({ part, box }) => {
                const least = part.closest('body > app-root > footer') ? 24 : 43.95;
                return !part.matches('.skip') && box.width > 1 && (box.width < least || box.height < least);
              })
              .map(({ part, box }) => {
                const name = part.getAttribute('aria-label') ?? part.textContent!.replace(/\s+/g, ' ').trim();
                return `${name}: ${box.width.toFixed(1)} × ${box.height.toFixed(1)}`;
              });
          }, menu);
          small.push(...found.map((what) => `${what}, ${address} ${menu} at ${sizeOf(size)}`));
          if (menu) await page.keyboard.press('Escape');
        }
      }
    }
    expect(small).toEqual([]);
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

test.describe('in a window so low that the panel lies below the picture', () => {
  test.use({ viewport: { width: 320, height: 380 } });

  test('a finger turns the car with a swipe to the side, and one up scrolls to the panel', async ({ page }) => {
    test.skip(isSafari(page), "In Safari's engine Playwright's fingers can only tap, and a mouse scrolls no page.");
    await withOnly(page, cars.slice(0, 1));
    await page.goto(`${car}/configure?quality=low`);
    const { eye } = await arrival(page);
    expect((await scrolled(page)).most).toBeGreaterThan(0);

    await swipe(page, [220, 160], [120, 160]);

    await expect.poll(async () => (await showroom(page))?.eye).not.toEqual(eye);
    expect((await scrolled(page)).by).toBe(0);

    await swipe(page, [220, 260], [220, 100]);

    await expect.poll(async () => (await scrolled(page)).by).toBeGreaterThan(80);
  });
});

test('the hall teaches a finger to swipe, then to tap, and names the car ahead, which the name opens too', async ({
  page,
}) => {
  const [walk, view] = ['Swipe to walk', 'Tap a car to view it'].map((words) => page.getByText(words));
  const name = page.locator('app-dial .words');
  await withOnly(page, cars.slice(0, 1));
  await page.goto('/hall?quality=low');
  await arrival(page);
  await expect(walk).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Scroll to walk')).toBeHidden();
  await expect(name).toHaveCSS('opacity', '0');

  await swipe(page, [300, 400], [240, 400]);

  await expect(walk).toHaveCount(0);
  await standsAt(page, { at: 'hall', position: 1 });
  await expect(view).toBeInViewport({ ratio: 1 });
  await expect(name).toHaveCSS('opacity', '1');
  // That is for a mouse, which the finger is in Safari's engine (hold). A finger points at nothing before it taps.
  if (!isSafari(page)) await expect(page.locator('app-pointer-label')).toHaveText('');

  await name.tap();

  await expect(page).toHaveURL(car);
});

// That page hides the picture, which has no size then, and the way back begins before it has one again.
test('the hall looks as it did before a page to read, and fits a phone that was turned there', async ({ page }) => {
  await withOnly(page, cars.slice(0, 1));
  const toRead = page.getByRole('heading', { level: 1, name: 'How it works' });
  const lensNow = async () => Math.round((await showroom(page))!.lens);
  await page.goto('/hall?quality=low');
  await arrival(page);
  const lenses = [await lensNow()];

  for (const window of [upright, onItsSide]) {
    await page.getByRole('link', { name: 'How it works' }).tap();
    await expect(toRead).toBeVisible();
    await page.setViewportSize(window);
    const { frames } = (await showroom(page))!;
    await page.goBack();
    await expect(toRead).toBeHidden();
    // Only a new picture has the lens of this window.
    await expect.poll(async () => (await showroom(page))!.frames).toBeGreaterThan(frames);
    await atRest(page);
    lenses.push(await lensNow());
  }

  // At least 45° across, and 38° high where that is more.
  const wide = Math.tan(Math.PI / 8) * (upright.height / upright.width);
  const high = Math.round((2 * Math.atan(wide) * 180) / Math.PI);
  expect(lenses).toEqual([high, high, 38]);
});

// Whoever cannot read small words makes a page larger with two fingers. At a car they bring the car closer, and on the
// panel below it the page.
test('two fingers enlarge the page on the street and in the hall, and at a car they bring the car closer', async ({
  page,
}) => {
  test.skip(isSafari(page), "In Safari's engine Playwright's fingers can only tap.");
  await withOnly(page, cars.slice(0, 1));
  const enlarged = () => page.evaluate(() => visualViewport!.scale);
  for (const [address, at] of Object.entries({ '/': 'entrance', '/hall': 'hall' })) {
    await page.goto(`${address}?quality=low`);
    await standsAt(page, { at });
    expect(await enlarged(), address).toBe(1);

    await spread(page, [195, 300], 60, 180);

    await expect.poll(enlarged, { message: address }).toBeGreaterThan(1.5);
  }

  await page.goto(`${car}?quality=low`);
  const { lens } = await arrival(page);
  await spread(page, [195, 200], 60, 180);
  await expect.poll(async () => (await showroom(page))!.lens).toBeLessThan(lens - 2);
  expect(await enlarged()).toBe(1);

  await spread(page, [195, 480], 60, 180);
  await expect.poll(enlarged).toBeGreaterThan(1.5);
});

test('the camera keeps the car between the bar and the views, on every tab', async ({ page }) => {
  await withOnly(page, cars.slice(0, 1));
  await page.goto(`${car}?quality=low`);
  await arrival(page);
  for (const name of ['The car', 'Paint', 'Wheels', 'Light']) {
    await tab(page, name).tap();
    const bar = await edges(page.locator('app-top-bar header'));
    const views = await edges(page.getByRole('group', { name: 'Views' }));
    await expect
      .poll(async () => (await showroom(page))!.covered, { message: name })
      .toEqual({ top: bar.bottom, right: 0, bottom: upright.height - views.top });
  }
});

test('a whole configuration takes taps alone, all within reach of the thumb of one hand', async ({ page }) => {
  await withOnly(page, cars.slice(0, 1));
  await page.goto(`${car}?quality=low`);
  await arrival(page);
  const tap = async (target: Locator) => {
    const { top, bottom } = await edges(target);
    expect(top >= upright.height * 0.4 && bottom <= upright.height).toBe(true);
    await target.tap();
  };
  const chosen = ['paint', 'finish', 'rims'].map((group) => anotherOf(first, group));

  await tap(tab(page, 'Paint'));
  await standsAt(page, { at: 'configure' });
  await tap(option(page, chosen[0]));
  await tap(option(page, chosen[1]));
  await tap(tab(page, 'Wheels'));
  // Rims and calipers show best from close by, so the camera goes there by itself.
  await standsAt(page, { at: 'configure', view: { code: 'detail' } });
  await tap(option(page, chosen[2]));
  await tap(viewButton(page, viewOf(first, 'side')));
  await standsAt(page, { at: 'configure', view: { code: 'side' } });

  await expect(total(page)).toHaveText(`Total ${totalOf(first, ...chosen)}`);
  await expect(total(page)).toBeInViewport({ ratio: 1 });
});
