import { expect, Page } from '@playwright/test';

/** The standard options of both published cars, as the configurator writes them into the address. */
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

/** What the 3D engine tells about itself as window.__showroom (section 2.10 of PLAN.md). */
export interface ShowroomState {
  place: { at: string; position?: number; slug?: string; view?: { code: string } } | null;
  arrived: boolean;
  /** The state of the camera rig, as section 2.4 of PLAN.md names them. */
  rig: string;
  /** Where the camera is, in metres, to the millimetre. */
  eye: number[] | null;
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

/** The model files in the picture on Low, once the lighter detailed model of each car has come. */
export const onLow = ['bmw-m3-1986/v1/lite.glb', 'hall/v3/hall.glb', 'porsche-911-turbo-1975/v1/lite.glb'];

/**
 * Waits until the camera stands at a place like this one, and until all detailed models have come on Low. Readying
 * them without a graphics card blocks the page for up to 15 s at a time, and what the API answers meanwhile shows
 * only after that.
 */
export async function standsInDetail(page: Page, place: object): Promise<void> {
  await standsAt(page, place);
  await expect.poll(async () => (await showroom(page))?.models, { timeout: 60_000 }).toEqual(onLow);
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
    requestAnimationFrame(record);
  });
  return () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return (window as { __frames?: Frame[] }).__frames ?? [];
    });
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
