import { expect, Page } from '@playwright/test';
import { cars } from './catalogue';
import { spoken, standsAt, tab, test, withOnly } from './showroom';

/**
 * The ways through the site with the keyboard alone: where the focus is after a change of page, and what a screen reader
 * reads out that no heading says. The way in from the street is in opening.spec.ts.
 */
test.use({ viewport: { width: 1366, height: 650 } });

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const about = (page: Page) => page.getByRole('contentinfo').getByRole('link', { name: 'How it works' });

test('a link in the last line leads the keyboard to the heading of its page, and Tab goes on from there', async ({
  page,
}) => {
  await page.goto('/credits');

  await about(page).focus();
  await page.keyboard.press('Enter');

  await expect(heading(page, 'How it works')).toBeFocused();
  await expect(heading(page, 'How it works')).toBeInViewport();
  await expect(heading(page, 'How it works')).toHaveCSS('outline-style', 'solid');

  // The bar stands above the heading, and everything else below it, the paints of a car first.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { checked: true })).toBeFocused();
});

// Safari gives a clicked link no focus, and draws a ring around what a program focuses then. GitHub's copy of its engine
// does neither, so the second test plays the part of Safari.
for (const clicked of ['gets the focus', 'gets no focus, as in Safari'] as const) {
  test(`after a click the heading has the focus too, but no ring, where the clicked link ${clicked}`, async ({ page }) => {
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
