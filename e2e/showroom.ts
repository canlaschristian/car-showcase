import { expect, Page } from '@playwright/test';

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
  hallPosition: number;
  quality: string;
  /** Frames drawn since the start. */
  frames: number;
  memory: { geometries: number; textures: number };
  /** The model files in the picture, sorted. */
  models: string[];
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
  await expect.poll(async () => (await showroom(page))?.arrived, { timeout: 30_000 }).toBe(true);
  return (await showroom(page)) as ShowroomState;
}

/**
 * A wall fades up once its name is drawn, which waits for the typeface. So the hall comes to rest only when its
 * walls glow fully, and the detailed car of the level is there.
 */
export async function hallAtRest(page: Page, models: string[]): Promise<ShowroomState> {
  await expect
    .poll(
      async () => {
        const state = await showroom(page);
        return [state?.models, state?.walls.map(({ open }) => open)];
      },
      { timeout: 30_000 },
    )
    .toEqual([models, [1]]);
  return (await showroom(page)) as ShowroomState;
}

/** What the engine showed in a frame: whether it stood at its place, and where the camera was. */
export interface Frame {
  arrived: boolean;
  eye: number[] | null;
}

/**
 * From now on writes down every frame of the page, and returns what it wrote. A frame of the page reads the state
 * that the engine's last frame left.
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
  return () => page.evaluate(() => (window as { __frames?: Frame[] }).__frames ?? []);
}

/**
 * A second car for the tests until the BMW has a model of its own: the BMW in the second bay, with its own name,
 * figures and light wall, and the model of the Porsche. The page gets it in place of the catalogue file.
 */
export async function withSecondCar(page: Page): Promise<void> {
  await page.route('**/catalogue/catalogue.json', async (route) => {
    const response = await route.fetch();
    const catalogue = await response.json();
    const [porsche] = catalogue.cars;
    const figures: Record<string, number> = {
      power: 200,
      'zero-to-100': 6.7,
      'top-speed': 235,
      weight: 1165,
    };
    const card = {
      ...porsche.card,
      slug: 'bmw-m3-1986',
      make: 'BMW',
      model: 'M3',
      variant: 'E30',
      year: 1986,
      wallText: 'M3',
      headline: porsche.card.headline.map((figure: { key: string }) => ({
        ...figure,
        number: figures[figure.key],
      })),
    };
    catalogue.cars.push({ ...porsche, card });
    catalogue.showroom.bays.push({ anchor: 'Bay_02', sequence: 2, car: card });
    await route.fulfill({ response, json: catalogue });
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
      { timeout: 30_000, intervals: [500] },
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
