import { expect } from '@playwright/test';
import { cars } from './catalogue';
import { arrival, dial, showroom, spoken, standsAt, test, withOnly } from './showroom';

// CI machines draw without a graphics card. A small picture on the Low level keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

test('when a car has left, its bay stays empty, and the page counts only the cars that are here', async ({ page }) => {
  const [first, , third] = cars;
  await withOnly(page, [first, third]);
  await page.goto('/hall?quality=low');
  await arrival(page);
  // It has a name for screen readers, which says where the visitor stands.
  const picture = page.locator('app-showroom-canvas canvas');

  for (const [position, words] of [
    `The hall, before the ${first.name}, car 1 of 2.`,
    'The hall, before an empty bay.',
    `The hall, before the ${third.name}, car 2 of 2.`,
  ].entries()) {
    await page.keyboard.press('ArrowRight');
    await standsAt(page, { at: 'hall', position: position + 1 });
    await expect(picture).toHaveAccessibleName(words);
  }
  // The mark has reached the third bay, and with it the name of its car.
  const ofTheThird = dial(page).getByRole('link', { name: third.name });
  await expect(ofTheThird).toHaveAttribute('aria-current', 'true');

  await ofTheThird.click();
  await standsAt(page, { at: 'car', slug: third.slug });
  await page.getByRole('link', { name: 'Previous car' }).click();
  await expect(spoken(page)).toHaveText(`${first.name}, ${first.card.year}. Car 1 of 2.`);
  await page.getByRole('link', { name: 'Next car' }).click();
  await expect(spoken(page)).toHaveText(`${third.name}, ${third.card.year}. Car 2 of 2.`);
  expect((await showroom(page))?.problems).toEqual([]);
});
