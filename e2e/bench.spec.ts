import { expect } from '@playwright/test';
import { cars } from './catalogue';
import { errorsOf, showroom, test, withOnly } from './showroom';

// CI machines draw without a graphics card. A small picture keeps that quick.
test.use({ viewport: { width: 640, height: 360 } });

test('the tour of ?bench leads from the street to every view and back, and shows its numbers', async ({ page }) => {
  // It stays a second at each stop, after everything there has come. So one car has to do.
  test.slow();
  const [car] = cars;
  await withOnly(page, [car]);
  // A camera that cuts needs fewer pictures than one that flies.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = errorsOf(page);

  await page.goto('/?bench&quality=low');

  const bench = page.getByRole('region', { name: 'Bench' });
  // The street, the opening and the hall, and the car with each of its views.
  await expect(bench).toHaveText(new RegExp(`^Bench, \\d+ of ${3 + 1 + car.views.length}: `));
  // Half a minute at a stop is the longest that the tour waits.
  const report = bench.locator('pre');
  await expect(report).toBeVisible({ timeout: 300_000 });
  const text = (await report.textContent())!;
  for (const part of ['Street', 'Opening', car.card.wallText, 'Hall', 'All']) {
    // Another line about the hall says when it showed, in words.
    const row = text.split('\n').find((line) => new RegExp(`^${part} +\\d`).test(line));
    // The median, the slowest 5%, the worst frame, and how many were late.
    expect(row?.slice(part.length), part).toMatch(/^( +[\d.]+){3} +\d+$/);
  }
  expect(text).toMatch(/^Low, 640 × 360 pixels on a page of 640 × 360 at 1, with less motion$/m);
  await expect(page).toHaveURL('/hall');

  // On a phone the name of a car on the dial lies behind the report, or a finger on "Copy" would lead to that car. In
  // so low a window the report fills the screen, however many lines it has.
  await page.setViewportSize({ width: 390, height: 400 });
  const onTop = await page.locator('app-dial a').first().evaluate((name) => {
    const { left, top, width, height } = name.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2)?.closest('app-bench, app-dial')?.localName;
  });
  expect(onTop).toBe('app-bench');

  expect((await showroom(page))?.problems).toEqual([]);
  expect(errors).toEqual([]);
});
