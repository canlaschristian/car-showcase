import type { Page } from '@playwright/test';
import { showroom } from './showroom';

/** Windows of computers, a tablet and phones, upright and on their side. */
export const windows = [[1366, 650], [1920, 950], [2560, 1300], [768, 1024], [390, 664], [320, 568], [844, 390]] as const;

/** The still picture that shows until the 3D picture is there. index.html shows the first one, before the program. */
export const still = (page: Page, of: 'street' | 'hall' | 'car' | null = null) =>
  page.locator(of ? `.still.${of}` : '.still');

/** Keeps files of the page back until the test lets them come. */
export async function hold(page: Page, files: RegExp): Promise<() => void> {
  let letThemCome: () => void = () => undefined;
  const late = new Promise<void>((resolve) => (letThemCome = resolve));
  await page.route(files, async (route) => {
    await late;
    await route.continue();
  });
  return letThemCome;
}

/** The point of the window at which the camera looks, and how many pixels a metre takes on a wall one metre before it. */
export interface Place {
  x: number;
  y: number;
  metre: number;
}

/**
 * Where the still picture shows its place. The styles of index.html say which part of that wall the picture holds, and
 * its shape has to be the same in them, in the window and in the file that take-stills.mjs has cut out.
 */
export const placeOfStill = (page: Page): Promise<Place & { shape: number[] }> =>
  still(page)
    .locator('img')
    .evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const { x, y, width, height } = image.getBoundingClientRect();
      const [across, above, below] = ['--across', '--above', '--below'].map((name) =>
        parseFloat(getComputedStyle(image).getPropertyValue(name)),
      );
      const metre = width / (2 * across);
      const said = (2 * across) / (above + below);
      return {
        x: x + width / 2,
        y: y + above * metre,
        metre,
        shape: [width / height / said, image.naturalWidth / image.naturalHeight / said],
      };
    });

/** Where the engine shows its place, from what it tells about its last picture. */
export async function placeInPicture(page: Page): Promise<Place> {
  const { lens, covered } = (await showroom(page))!;
  const { width, height } = page.viewportSize()!;
  const half = (height - covered.top - covered.bottom) / 2;
  return { x: (width - covered.right) / 2, y: covered.top + half, metre: half / Math.tan((lens * Math.PI) / 360) };
}

/** How far one lies beside the other: in pixels, and in percent of its size. */
export const apart = (one: Place, other: Place) =>
  Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y), 100 * Math.abs(one.metre / other.metre - 1));

/** Reads until two frames after each other say the same: after a change of the window a page needs some. */
export async function atRest<T>(page: Page, read: () => Promise<T>): Promise<T> {
  for (let last = ''; ; ) {
    const now = await read();
    if (JSON.stringify(now) === last) return now;
    last = JSON.stringify(now);
    await page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))));
  }
}
