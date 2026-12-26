import type { Locator, Page } from '@playwright/test';

/** Words on the page, where their lines stand, and how they are painted. */
interface Words {
  text: string;
  /** What shows of each line, in CSS pixels of the window: left, top, right and bottom. */
  lines: [number, number, number, number][];
  /** As the styles say it, and how opaque all that holds the words is, up to 1. */
  color: string;
  opacity: number;
  /** 4.5, or 3 for large letters (WCAG 2.2, 1.4.3). */
  asks: number;
}

/** The brightest and the darkest 3D picture that any row can make, whatever the camera shows. */
const WHITE = 'brightness(0) invert(1)';
const BLACK = 'brightness(0)';

/**
 * The words that stand out too little from what lies behind them. axe works that out from the styles, so it knows
 * nothing about words over a picture. Here every pixel behind the letters in the window counts, with a white 3D picture
 * and with a black one: a wall in a new colour is only a row in the database, and no test would look at it.
 *
 * @param unsure What axe could not decide, as selectors. What lies outside the window is scrolled into it.
 */
export async function paleWords(page: Page, unsure: readonly string[] = []): Promise<string[]> {
  const places = await page.evaluateHandle(() =>
    [...document.querySelectorAll('*')].map((element) => ({ element, top: element.scrollTop })),
  );
  const pale = new Set<string>();
  const waiting = new Set(unsure);
  let next: string | undefined;
  do {
    if (next) await page.locator(next).evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const { words, seen } = await page.evaluate(readWords, [...waiting]);
    for (const each of await paleOf(page, words)) pale.add(each);
    if (next && !seen.includes(next)) pale.add(`Nobody can see ${next}`);
    for (const each of [...seen, next ?? '']) waiting.delete(each);
    [next] = waiting;
  } while (next);
  await places.evaluate((all) => all.forEach(({ element, top }) => (element.scrollTop = top)));
  return [...pale];
}

async function paleOf(page: Page, words: Words[]): Promise<string[]> {
  // Before the hall has come, and when it does not come, the engine has no camera and leaves its canvas clear.
  const draws = await page.evaluate(() => !!(window as { __showroom?: { eye: unknown } }).__showroom?.eye);
  const picture = draws ? 'app-showroom-canvas canvas, app-still' : 'app-still';
  const pictures: string[] = [];
  // What changes when the letters get a colour that nothing here has lies behind them.
  for (const [colour, letters] of [[WHITE, 'transparent'], [BLACK, 'transparent'], [BLACK, '#f0f']]) {
    const style = await page.addStyleTag({
      content: `
        *, ::before, ::after, ::placeholder {
          -webkit-text-fill-color: ${letters} !important;
          text-decoration-color: transparent !important;
          caret-color: transparent !important;
          transition: none !important;
        }
        ${picture} { background: #000 !important; filter: ${colour} !important }`,
    });
    pictures.push(`data:image/png;base64,${(await page.screenshot({ scale: 'css' })).toString('base64')}`);
    await style.evaluate((element) => (element as Element).remove());
  }
  // The page itself may load no picture from an address like these.
  const reader = await page.context().newPage();
  const pale = await reader.evaluate(measure, [pictures, words] as const);
  await reader.close();
  return pale;
}

/** Runs in the page. Says too which of the selectors have words in the window. */
function readWords(selectors: string[]): { words: Words[]; seen: string[] } {
  const words: Words[] = [];
  const parts = selectors.map((selector) => [selector, document.querySelector(selector)] as const);
  const seen = new Set<string>();
  const panels = [...document.querySelectorAll(':popover-open')];

  const add = (element: Element, text: string, lines: DOMRectList) => {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    let opacity = 1;
    let [left, top, right, bottom] = [0, 0, innerWidth, innerHeight];
    for (let each: Element | null = element; each; each = each.parentElement) {
      const style = getComputedStyle(each);
      opacity *= Number(style.opacity);
      // Only a screen reader reads words that are cut off like this.
      if (style.clipPath !== 'none') return;
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        const box = each.getBoundingClientRect();
        [left, top] = [Math.max(left, box.left), Math.max(top, box.top)];
        [right, bottom] = [Math.min(right, box.right), Math.min(bottom, box.bottom)];
      }
    }
    const inWindow = [...lines]
      .map((line): Words['lines'][number] => [
        ...([Math.max(left, line.left), Math.max(top, line.top)] as const),
        ...([Math.min(right, line.right), Math.min(bottom, line.bottom)] as const),
      ])
      .filter(([from, above, to, below]) => to > from && below > above);
    if (inWindow.length === 0) return;
    for (const [selector, part] of parts) if (part === element) seen.add(selector);
    // What cannot be pressed now may be pale.
    if (element.closest('[aria-disabled=true], :disabled')) return;
    // An open panel is opaque, and nobody reads what lies under it.
    const over = panels.filter((panel) => !panel.contains(element)).map((panel) => panel.getBoundingClientRect());
    const { color, fontSize, fontWeight } = getComputedStyle(element);
    const size = parseFloat(fontSize);
    words.push({
      text,
      lines: inWindow.filter(([from, above, to, below]) =>
        over.every((box) => box.right <= from || box.left >= to || box.bottom <= above || box.top >= below),
      ),
      color,
      opacity,
      asks: size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700) ? 3 : 4.5,
    });
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    const letters = document.createRange();
    letters.selectNodeContents(node);
    if (text) add(node.parentElement!, text, letters.getClientRects());
  }
  for (const field of document.querySelectorAll<HTMLInputElement>('input:not([type=radio], [type=color])')) {
    add(field, field.value, field.getClientRects());
  }
  return { words, seen: [...seen] };
}

/** Runs in an empty page. */
async function measure([sources, words]: readonly [string[], Words[]]): Promise<string[]> {
  const pictures = await Promise.all(
    sources.map(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const { width, height } = image;
      const draw = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
      draw.drawImage(image, 0, 0);
      return { width, points: draw.getImageData(0, 0, width, height).data };
    }),
  );
  const [white, black, letters] = pictures;
  // Whatever way of writing a colour the styles use, a canvas knows its red, green and blue.
  const pixelOf = (color: string) => {
    const draw = document.createElement('canvas').getContext('2d')!;
    draw.fillStyle = color;
    draw.fillRect(0, 0, 1, 1);
    return draw.getImageData(0, 0, 1, 1).data;
  };
  const light = (color: readonly number[]) =>
    [0.2126, 0.7152, 0.0722].reduce((sum, share, k) => {
      const value = color[k] / 255;
      return sum + share * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    }, 0.05);

  const pale: string[] = [];
  for (const { text, lines, color, opacity, asks } of words) {
    const [red, green, blue, alpha] = pixelOf(color);
    const ink = (alpha / 255) * opacity;
    let worst = Infinity;
    for (const [left, top, right, bottom] of lines) {
      for (let row = Math.floor(top); row < bottom; row++) {
        for (let column = Math.floor(left); column < right; column++) {
          const k = (row * letters.width + column) * 4;
          // At least half of a pixel. The rest is the soft edge of a letter, or one that something else covers.
          const isLetter = [0, 1, 2].some((c) => Math.abs(letters.points[k + c] - black.points[k + c]) > 100);
          if (!isLetter) continue;
          for (const { points } of [white, black]) {
            const behind = [points[k], points[k + 1], points[k + 2]];
            const one = light(behind.map((value, c) => [red, green, blue][c] * ink + value * (1 - ink)));
            const other = light(behind);
            worst = Math.min(worst, Math.max(one, other) / Math.min(one, other));
          }
        }
      }
    }
    if (worst < asks) pale.push(`"${text.slice(0, 50)}" has a contrast of ${worst.toFixed(2)}, and needs ${asks}`);
  }
  return pale;
}

/**
 * How well a colour stands out from the brightest point behind a part of the page, as WCAG 2 works it out: 4.5 is
 * enough for small text. The test makes the words there transparent first. It says too where in the window that point
 * is, how bright it is below and beside it, and where the part begins.
 *
 * One point alone does not count, so this takes the darker one of two side by side: in Safari's engine the point in the
 * corner of the window is a little brighter than the ground around it.
 */
export async function contrastOver(
  page: Page,
  words: Locator,
  colour: readonly number[],
): Promise<{ contrast: number; brightest: string }> {
  // Only the whole pixels inside the box. Safari's engine rounds a cut down to whole pixels, and where a box begins in
  // the second half of one, that takes in a row of the picture above the ground that the words lie on.
  const { x, y, width, height } = (await words.boundingBox())!;
  const [left, top] = [Math.ceil(x), Math.ceil(y)];
  const clip = { x: left, y: top, width: Math.floor(x + width) - left, height: Math.floor(y + height) - top };
  const picture = await page.screenshot({ clip });
  // The page itself may load no picture from an address like this one.
  const reader = await page.context().newPage();
  const { contrast, place, levels } = await reader.evaluate(
    async ([source, colour]) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const draw = canvas.getContext('2d')!;
      draw.drawImage(image, 0, 0);
      const points = draw.getImageData(0, 0, image.width, image.height).data;
      const light = (colour: ArrayLike<number>) =>
        [0.2126, 0.7152, 0.0722].reduce((sum, share, k) => {
          const value = colour[k] / 255;
          return sum + share * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        }, 0.05);
      let [brightest, place, last] = [0, 0, 0];
      for (let k = 0; k < points.length; k += 4) {
        const here = light(points.subarray(k, k + 3));
        if (Math.min(last, here) > brightest) [brightest, place] = [Math.min(last, here), k / 4 - 1];
        last = here;
      }
      const levels = [image.width, 1].map((step) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => points[4 * (place + k * step)]));
      return { contrast: light(colour) / brightest, place: [place % image.width, Math.floor(place / image.width)], levels };
    },
    [`data:image/png;base64,${picture.toString('base64')}`, colour] as const,
  );
  await reader.close();
  const red = `red ${levels[0].join(' ')} down and ${levels[1].join(' ')} across`;
  return { contrast, brightest: `${left + place[0]}, ${top + place[1]} (${red}) in a part that begins at ${x}, ${y}` };
}
