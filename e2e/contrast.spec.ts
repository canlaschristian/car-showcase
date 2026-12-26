import { expect, Page } from '@playwright/test';
import { cars } from './catalogue';
import { contrastOver, paleWords } from './contrast';
import { test } from './showroom';

/**
 * Whether the words can be read, whatever the picture behind them shows. brokenRules asks that too, wherever a test
 * looks at the rules of accessibility, with the hall behind the words. No hall comes here, so there is time to look at
 * every shape of a window.
 */
const [{ slug }] = cars;
const windows = [
  ...[[195, 332], [320, 568], [390, 664], [430, 932]], // phones held upright, the first zoomed in
  ...[[568, 320], [844, 390]], // and on their side
  ...[[768, 1024], [1024, 700], [1366, 400], [1366, 650], [1920, 1080], [2560, 1300]],
];

// The engine draws in every size of the window, also without a hall. On the level High the largest one keeps a processor
// busy for so long that the next page of the same browser waits for its first picture.
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('longhall.quality', 'low')));

async function paleInAnyWindow(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const [width, height] of windows) {
    await page.setViewportSize({ width, height });
    found.push(...(await paleWords(page)).map((words) => `${width} × ${height}: ${words}`));
  }
  return found;
}

for (const [place, address] of Object.entries({
  'on the street': '/',
  'in the hall': '/hall',
  'at a car': `/cars/${slug}`,
  'beside its options': `/cars/${slug}/configure`,
  'beside the rows of a paint': '/about/rows',
  'on the way to a car that somebody has made': '/b/7kq2m9xt',
})) {
  test(`every word ${place} stands out from a white picture and from a black one, in every window`, async ({ page }) => {
    // Neither the models nor that car ever come.
    await page.route(/\/models\/|\/api\//, () => undefined);
    await page.goto(address);
    await expect(page.locator('app-still')).toBeVisible();
    // What the page of that car says changes after two seconds. These words stay for three minutes.
    if (address.startsWith('/b/')) await expect(page.getByText('a database that sleeps')).toBeVisible();
    else await expect(page.locator('app-loading-screen')).toHaveCSS('opacity', '1');
    // What the hall says then lies on the picture, without a ground of its own.
    if (address === '/hall') {
      await page.getByRole('button', { name: 'Walk on' }).click();
      await expect(page.locator('app-hint p')).toHaveCSS('opacity', '1');
    }

    expect(await paleInAnyWindow(page)).toEqual([]);
  });
}

// The hall has light walls and lit windows in the colours of the cars, so the picture gets darker towards its end.
test('every word on "How it works" stands out from the picture there, in every window', async ({ page }) => {
  await page.goto('/about');
  await expect.poll(() => page.locator('.band img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeTruthy();

  expect(await paleInAnyWindow(page)).toEqual([]);
});

// The forecourt ends at a straight line, which runs behind the words in most windows, and at a zoom of 200% they lie
// over the front of the hall and its lit windows. White is brighter than all of it, and 18 is the contrast on black.
test('the words on the street have a ground as dark as the forecourt, and as high as they are', async ({ page }) => {
  await page.route('**/models/**', () => undefined); // The hall is hidden anyway.
  await page.goto('/');
  // A picture waits for the typeface, and a box does not. With other letters the words have another height.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content: `
      app-showroom-canvas, .invitation > * { visibility: hidden !important }
      body { background: white !important }`,
  });
  const pale: string[] = [];
  for (const [width, height] of windows) {
    await page.setViewportSize({ width, height });
    const { contrast, brightest } = await contrastOver(page, page.locator('.invitation'), [236, 238, 241]);
    if (contrast > 15) continue;
    const ground = await page.locator('.invitation').evaluate((words) => {
      const { top, height, backgroundImage } = getComputedStyle(words, '::before');
      return `from ${top}, ${height} high, ${backgroundImage}`;
    });
    pale.push(`${width} × ${height}: ${contrast.toFixed(2)} at ${brightest}, over a ground ${ground}`);
  }
  expect(pale).toEqual([]);
});
