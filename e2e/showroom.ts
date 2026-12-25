import AxeBuilder from '@axe-core/playwright';
import { BrowserContext, expect, Locator, Page, test as base } from '@playwright/test';

/**
 * Blurs the pictures of light with 16 samples for each point, where Three.js takes 256. The hall makes seven of these
 * pictures before it arrives, and six after each landing. A graphics card needs a few milliseconds for one, and the
 * processor of the tests 0.75 s, which was most of the time of every test with the hall. No test checks how a picture
 * looks. One compares two of them with each other, and both have this blur.
 */
export async function blurCheaply(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const { shaderSource } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      shaderSource.call(this, shader, source.replace('#define GGX_SAMPLES 256u', '#define GGX_SAMPLES 16u'));
    };
  });
}

/** Playwright's own test, with a page that draws the hall sooner. A test that opens a second window does it there. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await blurCheaply(context);
    await use(context);
  },
});

/** The five cars from the doors to the end of the hall, and the folders of their files, as the seed files name them. */
export const cars = [
  { slug: 'porsche-911-turbo-1975', name: 'Porsche 911 Turbo', files: 'porsche-911-turbo-1975/v2' },
  { slug: 'bmw-m3-1986', name: 'BMW M3', files: 'bmw-m3-1986/v1' },
  { slug: 'mazda-rx7-1992', name: 'Mazda RX-7', files: 'mazda-rx7-1992/v1' },
  { slug: 'audi-r8-2015', name: 'Audi R8', files: 'audi-r8-2015/v1' },
  { slug: 'lancia-delta-integrale-1993', name: 'Lancia Delta HF Integrale', files: 'lancia-delta-integrale-1993/v1' },
];

/** The parts of the catalogue file that name the cars. */
interface Catalogue {
  showroom: { bays: { car: { slug: string } }[] };
  cars: { card: { slug: string } }[];
}

/** Opens a showroom with only these cars, as if the seed files of the others said that they are not published. */
export async function withOnly(page: Page, shown: { slug: string }[]): Promise<void> {
  await page.route('**/catalogue/catalogue.json', async (route) => {
    const response = await route.fetch();
    const catalogue: Catalogue = await response.json();
    const isShown = (car: { slug: string }) => shown.some(({ slug }) => slug === car.slug);
    catalogue.showroom.bays = catalogue.showroom.bays.filter(({ car }) => isShown(car));
    catalogue.cars = catalogue.cars.filter(({ card }) => isShown(card));
    await route.fulfill({ response, json: catalogue });
  });
}

/** The dial along the bottom of the hall, whose names and ticks lead to the cars. */
export const dial = (page: Page) => page.getByRole('navigation', { name: 'Cars in the hall' });

/** What a screen reader reads out when something has changed that no heading says. */
export const spoken = (page: Page) => page.locator('main > .for-screen-readers[aria-live]');

/** The standard options of the Porsche, as the configurator writes them into the address. */
export const standard =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

/** "paint-lagoon-blue" belongs to the group "paint". */
const groupOf = (code: string) => code.slice(0, code.indexOf('-'));
/** The standard options with these in place of their group's, in the order of the address. */
export const withOptions = (...codes: string[]) =>
  standard
    .split('.')
    .map((code) => codes.find((other) => groupOf(other) === groupOf(code)) ?? code)
    .join('.');
/** The standard options of the BMW. The cars differ only in the paint that they come in. */
export const standardOfTheBmw = withOptions('paint-paper-white');

/** The radio button of an option, by its name without its price: "Lagoon blue" is "Lagoon blue + $650". */
export const radio = (page: Page, name: string) =>
  page.getByRole('radio', { name: new RegExp(`^${name}( \\+ \\$[\\d,]+)?$`) });
/** What a mouse clicks to choose an option: the label around its radio button, which only a screen reader sees. */
export const option = (page: Page, name: string) => page.locator('label', { has: radio(page, name) });
/** The total, which a screen reader reads out each time it changes. */
export const total = (page: Page) => page.locator('[aria-live="polite"]', { hasText: 'Total' });

export const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
/** What the page says about the saved build, with its link. */
export const saved = (page: Page) => page.locator('app-save-status');

/** The rules of accessibility that the page breaks now, of all those that axe can check. */
export async function brokenRules(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`);
}

/**
 * Which of these parts of the page leave the window, and which lie on one another, in words.
 *
 * @param parts The name of each part, and what finds it.
 */
export const misplaced = (page: Page, parts: Record<string, string>): Promise<string[]> =>
  page.evaluate((parts) => {
    const boxes = Object.entries(parts).map(([name, selector]) => ({
      name,
      box: document.querySelector(selector)!.getBoundingClientRect(),
    }));
    const found = boxes
      .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
      .map(({ name }) => `${name} leaves the window`);
    for (const [k, one] of boxes.entries()) {
      for (const other of boxes.slice(k + 1)) {
        const apart =
          one.box.right <= other.box.left ||
          other.box.right <= one.box.left ||
          one.box.bottom <= other.box.top ||
          other.box.bottom <= one.box.top;
        if (!apart) found.push(`${one.name} lies on ${other.name}`);
      }
    }
    return found;
  }, parts);

/**
 * How well a colour stands out from the brightest point behind a part of the page, as WCAG 2 works it out: 4.5 is
 * enough for small text. The test makes the words there transparent first.
 */
export async function contrastOver(page: Page, words: Locator, colour: readonly number[]): Promise<number> {
  // Only the whole pixels inside the box. Safari's engine rounds a cut down to whole pixels, and where a box begins in
  // the second half of one, that takes in a row of the picture above the ground that the words lie on.
  const { x, y, width, height } = (await words.boundingBox())!;
  const [left, top] = [Math.ceil(x), Math.ceil(y)];
  const clip = { x: left, y: top, width: Math.floor(x + width) - left, height: Math.floor(y + height) - top };
  const picture = await page.screenshot({ clip });
  // The page itself may load no picture from an address like this one.
  const reader = await page.context().newPage();
  const contrast = await reader.evaluate(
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
      let brightest = 0;
      for (let k = 0; k < points.length; k += 4) {
        brightest = Math.max(brightest, light(points.subarray(k, k + 3)));
      }
      return light(colour) / brightest;
    },
    [`data:image/png;base64,${picture.toString('base64')}`, colour] as const,
  );
  await reader.close();
  return contrast;
}

/** What the 3D engine tells about itself as window.__showroom (section 2.10 of PLAN.md). */
export interface ShowroomState {
  place: { at: string; position?: number; slug?: string; view?: { code: string } } | null;
  arrived: boolean;
  /** The state of the camera rig, as section 2.4 of PLAN.md names them. */
  rig: string;
  /** Where the camera is, in metres, to the millimetre. */
  eye: number[] | null;
  /** How far the gate stands open, from 0 to 1. */
  gate: number | null;
  /** The height of the picture in degrees. */
  lens: number;
  /**
   * The part of the canvas that the camera keeps free of the car, in pixels from its right and from its bottom edge:
   * what the panels of the page cover, at most 60% of each side.
   */
  covered: { right: number; bottom: number };
  hallPosition: number;
  quality: string;
  /** Frames drawn since the start. */
  frames: number;
  memory: { geometries: number; textures: number };
  /** The model files in the picture, sorted. */
  models: string[];
  /** The model files on their way. */
  waiting: number;
  /**
   * The colours that the options of each car give its materials, in the model that its bay shows: by the car's slug,
   * then by the name of the material, such as "Body_Paint". A colour that glides changes from frame to frame.
   */
  colors: Record<string, Record<string, string>>;
  /**
   * The light wall behind each car: how its name came out, how brightly it glows from 0 to 1, its colour, where its
   * name stands (its size, 1 as it was drawn, and how far it moved along the wall) and how much of the name the
   * picture shows where no panel covers it, from 0 to 1.
   */
  walls: {
    bay: string;
    text: string;
    nameShare: number;
    typeface: string;
    open: number;
    color: string;
    name: { scale: number; offsetM: number };
    nameSeen: number | null;
  }[];
  problems: string[];
}

/** Empty as long as no page has asked for the hall. */
export const showroom = (page: Page): Promise<ShowroomState | undefined> =>
  page.evaluate(() => (window as { __showroom?: ShowroomState }).__showroom);

/** The 3D part is tested through its state and not through pictures. So a test waits here, and then asks. */
export async function arrival(page: Page): Promise<ShowroomState> {
  await expect.poll(async () => (await showroom(page))?.arrived).toBe(true);
  return (await showroom(page)) as ShowroomState;
}

/** Waits until the camera stands at a place like this one. */
export async function standsAt(page: Page, place: object): Promise<void> {
  await expect
    .poll(async () => {
      const state = await showroom(page);
      return { place: state?.place, arrived: state?.arrived };
    })
    .toMatchObject({ place, arrived: true });
}

/**
 * The model files in the picture once everything has come: the detailed models of the car where the visitor stands and
 * of its neighbours, and the light ones of the others.
 *
 * @param position 1 is the first car. In the doorway the visitor stands before that one too.
 */
export const modelsAt = (position: number, detailed: 'hero' | 'lite' = 'lite', shown = cars) =>
  [
    'hall/v3/hall.glb',
    ...shown.map(({ files }, k) => `${files}/${Math.abs(k + 1 - position) <= 1 ? detailed : 'far'}.glb`),
  ].sort();
/** Those in the doorway and at the first car on Low. */
export const onLow = modelsAt(1);

/**
 * Waits until the camera stands at a place like this one, and until all detailed models have come on Low. Readying
 * them without a graphics card keeps the page busy for seconds, and what the API answers meanwhile shows only after
 * that.
 */
export async function standsInDetail(page: Page, place: object, models = onLow): Promise<void> {
  await standsAt(page, place);
  await expect.poll(async () => (await showroom(page))?.models).toEqual(models);
}

/**
 * A wall fades up once its name is drawn, which waits for the typeface. So the hall comes to rest only when the
 * wall of every car glows fully, and the detailed model of each car is there for the level.
 */
export async function hallAtRest(page: Page, models: string[]): Promise<ShowroomState> {
  const cars = models.filter((file) => !file.startsWith('hall/')).length;
  await expect
    .poll(async () => {
      const state = await showroom(page);
      return [state?.models, state?.walls.map(({ open }) => open)];
    })
    .toEqual([models, Array<number>(cars).fill(1)]);
  return (await showroom(page)) as ShowroomState;
}

/** What the engine showed in a frame: whether it stood at its place, and where the camera was. */
export interface Frame {
  arrived: boolean;
  eye: number[] | null;
}

/**
 * From now on writes down every frame of the page, and returns what it wrote. A frame of the page reads the state
 * that the engine's last frame left, so it waits for one more frame before it returns.
 */
export async function recordFrames(page: Page): Promise<() => Promise<Frame[]>> {
  await page.evaluate(() => {
    const frames: Frame[] = [];
    const record = () => {
      const state = (window as { __showroom?: ShowroomState }).__showroom;
      if (state) {
        frames.push({ arrived: state.arrived, eye: state.eye });
      }
      requestAnimationFrame(record);
    };
    (window as { __frames?: Frame[] }).__frames = frames;
    // At once: a picture can take a second without a graphics card, and the next frame may be past the start already.
    record();
  });
  return () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return (window as { __frames?: Frame[] }).__frames ?? [];
    });
}

/**
 * Stops the page's clock, which the test has installed before it opened the page. From then on the page's time goes
 * on only when the test lets it pass, one frame for every 100 ms. So a test can look at each moment of a move, however
 * long this computer needs to draw a picture. Such a move is up to 0.4 s behind that time: the page asks for it a frame
 * after the click, its first frame only starts the clock, and each of the next two brings it on by 17 ms.
 */
export async function stopTheClock(page: Page): Promise<(ms: number) => Promise<void>> {
  // The clock jumps ahead to that time, so it must not have passed yet when the browser gets there: a computer that
  // draws on its processor may be a few seconds late.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));
  return async (ms) => {
    for (let left = ms; left > 0; left -= 100) {
      await page.clock.fastForward(Math.min(100, left));
    }
  };
}

/** Waits until the engine draws no more frames: everything has loaded and stands still. */
export async function atRest(page: Page): Promise<void> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const frames = (await showroom(page))?.frames ?? -1;
        const resting = frames === last;
        last = frames;
        return resting;
      },
      { intervals: [500] },
    )
    .toBe(true);
}

/** Collects what goes wrong on a page, so that a test can expect nothing. */
export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

/** The API's word that its database is asleep and wakes up. */
export const asleep = {
  status: 503,
  headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '10' },
  body: '{}',
};
