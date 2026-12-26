import { expect, Locator, Page } from '@playwright/test';
import { cars } from './catalogue';
import { share, spoken, standsAt, tab, test, withoutModels, withOnly } from './showroom';

/**
 * The ways through the site with the keyboard alone: where the focus is after a change of page, whether it can be seen,
 * and what a screen reader reads out that no heading says. The way in from the street is in opening.spec.ts.
 *
 * Each way is walked twice, in the window of a laptop and in the same one at a zoom of 200%.
 */
const laptop = { width: 1366, height: 650 };
const zoomed = { width: 683, height: 384 };

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const about = (page: Page) => page.getByRole('contentinfo').getByRole('link', { name: 'How it works' });

for (const size of [laptop, zoomed]) {
  test.describe(`at ${size.width} × ${size.height}`, () => {
    test.use({ viewport: size });

    test('a link in the last line leads the keyboard to the heading of its page, and Tab goes on from there', async ({
      page,
    }) => {
      await page.goto('/credits');

      await about(page).focus();
      await page.keyboard.press('Enter');

      await expect(heading(page, 'How it works')).toBeFocused();
      await expect(heading(page, 'How it works')).toBeInViewport();
      await expect(heading(page, 'How it works')).toHaveCSS('outline-style', 'solid');

      // The bar stands above the heading, and everything else below it, the paints of a car first, once they are here.
      await expect(page.getByRole('table')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('radio', { checked: true })).toBeFocused();
    });

    // Safari gives a clicked link no focus, and draws a ring around what a program focuses then. GitHub's copy of its
    // engine does neither, so the second test plays the part of Safari.
    for (const clicked of ['gets the focus', 'gets no focus, as in Safari'] as const) {
      test(`after a click the heading has the focus too, but no ring, where the link ${clicked}`, async ({ page }) => {
        if (clicked !== 'gets the focus') {
          await page.addInitScript(() => addEventListener('mousedown', (event) => event.preventDefault()));
        }
        await page.goto('/credits');

        await about(page).click();

        await expect(heading(page, 'How it works')).toBeFocused();
        await expect(heading(page, 'How it works')).toHaveCSS('outline-style', 'none');
      });
    }

    test('from car to car the focus stays and the name is read out, and other pages begin at their heading', async ({
      page,
    }) => {
      const [first, second, third] = cars;
      const said = ({ name, card }: (typeof cars)[number], place: number) => `${name}, ${card.year}. Car ${place} of 3.`;
      await withOnly(page, [first, second, third]);
      await page.goto(`/cars/${first.slug}?quality=low`);
      await standsAt(page, { at: 'car', slug: first.slug });
      await expect(spoken(page)).toHaveText('');

      const next = page.getByRole('link', { name: 'Next car' });
      await next.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/cars/${second.slug}`);
      await expect(spoken(page)).toHaveText(said(second, 2));
      await expect(next).toBeFocused();

      // Both tabs of a car are one page, so the focus goes to the open one and not to a heading.
      await page.getByRole('link', { name: 'All options' }).focus();
      await page.keyboard.press('Enter');
      await expect(heading(page, `Configure the ${second.name}`)).toBeAttached();
      await expect(tab(page, 'Options')).toBeFocused();
      await expect(tab(page, 'Options')).toHaveCSS('outline-style', 'solid');
      await expect(spoken(page)).toHaveText('');

      // The arrows lead on from there too, although it lies in the panel, whose options use them.
      await page.keyboard.press('ArrowLeft');
      await expect(spoken(page)).toHaveText(said(first, 1));
      await expect(tab(page, 'Options')).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(spoken(page)).toHaveText(said(second, 2));

      await next.focus();
      await page.keyboard.press('Enter');
      await expect(heading(page, `Configure the ${third.name}`)).toBeAttached();
      await expect(spoken(page)).toHaveText(said(third, 3));
      await expect(next).toBeFocused();

      // Escape goes up one level at a time, and Back returns.
      await page.keyboard.press('Escape');
      await expect(tab(page, 'The car')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(heading(page, 'The hall')).toBeFocused();
      await page.goBack();
      await expect(page.getByRole('heading', { level: 1, name: third.name })).toBeFocused();
    });
  });
}

/**
 * Goes on with Tab until every place had its turn, and says how many there were and which of them could not be seen as a
 * whole: cut by the edge of the window or of a list, or covered by the bar, a panel or anything else.
 */
async function walkWithTab(page: Page): Promise<{ places: number; hidden: string[] }> {
  const visited = await page.evaluateHandle(() => new Set<Element>());
  const hidden: string[] = [];
  for (let places = 0; ; places++) {
    await page.keyboard.press('Tab');
    const stop = await visited.evaluate(async (visited) => {
      // What lies over the place that gets the focus closes before the next picture, or right after it where the browser
      // scrolls that late.
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const focused = document.activeElement;
      if (!focused || focused === document.body || visited.has(focused)) return null;
      visited.add(focused);
      // A radio button lies unseen in its tile. A link can take two lines.
      const shown = focused.closest('label') ?? focused;
      const words = (element: Element) => element.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
      const covers = [...shown.getClientRects()].flatMap(({ left, top, width, height }) =>
        [[0.5, 0.5], [0.05, 0.1], [0.95, 0.1], [0.05, 0.9], [0.95, 0.9]].flatMap(([x, y]) => {
          const [across, down] = [left + x * width, top + y * height];
          const found = document.elementFromPoint(across, down);
          if (shown.contains(found)) return [];
          const what = found ? `${found.localName}.${found.className} "${words(found)}"` : 'nothing of the page';
          return [`${what} at ${Math.round(across)}, ${Math.round(down)}`];
        }),
      );
      const { left, top, right, bottom } = shown.getBoundingClientRect();
      const box = [left, top, right, bottom].map(Math.round).join(', ');
      return { name: `${focused.getAttribute('aria-label') ?? words(shown)} (${box})`, covers };
    }, undefined);
    if (!stop) return { places, hidden };
    if (stop.covers.length > 0) hidden.push(`${stop.name} lies under ${stop.covers.join(' and ')}`);
  }
}

// None of it needs the hall, whose words "Try again" then take a place on the way too.
const [car] = cars;
const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
/** Opens a panel with its button. Its heading gets the focus a moment later. */
const withPanel = (button: (page: Page) => Locator) => async (page: Page) => {
  await button(page).press('Enter');
  await expect(page.locator(':popover-open').getByRole('heading', { level: 2 })).toBeFocused();
};
const pages: [name: string, address: string, opens?: (page: Page) => Promise<void>][] = [
  ['the street', '/'],
  ['the street with Settings open', '/', withPanel(settings)],
  ['the hall', '/hall'],
  ['the hall with its list open', '/hall', (page) => page.getByRole('button', { name: 'All cars' }).press('Enter')],
  ['a car', `/cars/${car.slug}`],
  ['a car with Settings open', `/cars/${car.slug}`, withPanel(settings)],
  ['the options', `/cars/${car.slug}/configure`],
  ['the options with Share open', `/cars/${car.slug}/configure`, withPanel(share)],
  ['the rows of a paint', '/about/rows'],
  ['a car on its way', '/b/7kq2m9xt'],
  ['How it works', '/about'],
  ['Credits', '/credits'],
  ['a page that does not exist', '/nothing'],
];
for (const [name, address, opens] of pages) {
  test(`with Tab the keyboard reaches nothing hidden on ${name}`, async ({ page }) => {
    await withoutModels(page);
    await page.route('**/api/**', () => undefined);
    for (const size of [laptop, zoomed]) {
      await page.setViewportSize(size);
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
      if (address === '/about') await expect(page.getByRole('table')).toBeVisible();
      await opens?.(page);

      const { places, hidden } = await walkWithTab(page);

      expect(hidden, `${size.width} × ${size.height}`).toEqual([]);
      expect(places).toBeGreaterThan(2);
    }
  });
}

/** What the test below writes into the page once it has let the page scroll late. */
type Late = { hasScrolledLate?: boolean };

// Safari's engine scrolls from a timer to what gets the focus, so now and then a picture comes before that. This plays
// its part in every browser, and each time.
test('with Tab nothing stays hidden either where the browser draws a picture before it scrolls', async ({ page }) => {
  await page.addInitScript(() => {
    let before = 0;
    addEventListener('keydown', () => (before = scrollY), true);
    // The page asks for its next picture later than this, so there nothing has scrolled yet.
    const putBack = () => {
      const after = scrollY;
      if (after === before) return;
      scrollTo(0, before);
      setTimeout(() => scrollTo(0, after));
      (window as Late).hasScrolledLate = true;
    };
    addEventListener('focusin', () => requestAnimationFrame(putBack), true);
  });
  await withoutModels(page);
  await page.route('**/api/**', () => undefined);
  await page.setViewportSize(zoomed);
  await page.goto(`/cars/${car.slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
  await withPanel(settings)(page);

  const { hidden } = await walkWithTab(page);

  expect(hidden).toEqual([]);
  expect(await page.evaluate(() => (window as Late).hasScrolledLate)).toBe(true);
});
