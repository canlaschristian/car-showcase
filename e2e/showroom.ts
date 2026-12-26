import AxeBuilder from '@axe-core/playwright';
import { BrowserContext, expect, Page, test as base } from '@playwright/test';
import type { Car, Catalogue, Option } from './catalogue';
import { paleWords } from './contrast';

/** What blurCheaply writes into the page once it has replaced its line. */
type Blurred = { blurredCheaply?: boolean };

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
      const cheap = source.replace('#define GGX_SAMPLES 256u', '#define GGX_SAMPLES 16u');
      if (cheap !== source) (window as Blurred).blurredCheaply = true;
      shaderSource.call(this, shader, cheap);
    };
  });
}

/** Whether blurCheaply has found its line. Only the shader that blurs has it, so the hall has to be there first. */
export const blursCheaply = (page: Page) => page.evaluate(() => !!(window as Blurred).blurredCheaply);

/** Playwright's own test, with a page that draws the hall sooner. A test that opens a second window does it there. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await blurCheaply(context);
    await use(context);
  },
});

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

/** The dial along the bottom of the hall, whose names lead to the cars. */
export const dial = (page: Page) => page.getByRole('navigation', { name: 'Cars in the hall' });

/** Opens a car from the list in the bar, which leads from every page to every car. */
export async function openCar(page: Page, { name }: { name: string }): Promise<void> {
  const list = page.locator('#cars');
  await page.locator('[popovertarget=cars]').click();
  await list.getByRole('link', { name }).click();
  await expect(list).toBeHidden();
}

/** What a screen reader reads out when something has changed that no heading says. */
export const spoken = (page: Page) => page.locator('main > .for-screen-readers[aria-live]');

/**
 * A tab of the panel of a car: "The car" and "Options", and on an upright phone in place of the second one its parts,
 * "Paint", "Wheels" and "Light".
 */
export const tab = (page: Page, name: string) => page.locator('.panel .tabs').getByRole('link', { name });

/** The options of a group, such as the paints. */
export const choices = (page: Page, { label }: { label: string }) =>
  page.getByRole('radiogroup', { name: label, exact: true });
/** The radio button of an option, in its own group: the light around the car can be white, and the light wall too. */
export const radio = (page: Page, { group, name }: Option) =>
  choices(page, group).getByRole('radio', { name, exact: true });
/** The tile of an option, with its look, its name and its price. */
export const option = (page: Page, { group, name }: Option) =>
  choices(page, group).locator('label', { has: page.getByRole('radio', { name, exact: true }) });
/** A paint on the page "How it works", which names them without their prices. */
export const paintByName = (page: Page, { group, label }: Option) =>
  page
    .getByRole('group', { name: group.label, exact: true })
    .locator('label', { has: page.getByRole('radio', { name: label, exact: true }) });
/** The switch of a group that is only on or off, such as the headlights. */
export const toggle = (page: Page, { label }: { label: string }) => page.getByRole('switch', { name: label });
/** The button that shows a car from one of its views. */
export const viewButton = (page: Page, { label }: { label: string }) =>
  page.getByRole('group', { name: 'Views' }).getByRole('button', { name: label, exact: true });
/** The total, which a screen reader reads out each time it changes. */
export const total = (page: Page) => page.locator('[aria-live="polite"]', { hasText: 'Total' });

/** The button in the foot of the panel that opens "Share". Its name also says when a short link has come meanwhile. */
export const share = (page: Page) => page.locator('[popovertarget=share]');
/** The panel "Share", with the links to the car that shows. */
export const sharing = (page: Page) => page.getByRole('dialog', { name: /^Share this / });
/** Opens it and asks for a short link, which saves the car in the database. */
export async function makeShortLink(page: Page): Promise<void> {
  await share(page).click();
  await sharing(page).getByRole('button', { name: 'Make a short link' }).click();
}
/** The part about the short link: the button that makes it, what it waits for, and then the link itself. */
export const short = (page: Page) => sharing(page).locator('.short');
export const shortLink = (page: Page) => short(page).getByRole('link');
/** What a line says on every page about the car that somebody has made for the visitor, with its buttons. */
export const sharedCar = (page: Page) => page.locator('app-shared-car-line');

/**
 * A name with a space before a comma or a full stop, such as "Wheels , changed". Hidden words in a box of their own
 * bring it, and a screen reader stops there twice.
 */
const STRAY_SPACE = /"[^"]*\s[,.:;!?](?=\s|")[^"]*"/;

/** The line about a switch lies in its button and describes it. axe asks whether it belongs to the name (ui/switch.ts). */
const isDecided = (rule: string, { html }: { html: string }) =>
  rule === 'label-content-name-mismatch' && html.includes('role="switch"');

/**
 * The rules of accessibility that the page breaks once nothing on it fades any more: of all those that axe can check,
 * also where axe itself cannot decide, names with a stray space, and words that are too pale. Half-way through a fade
 * every word is too pale, or it goes while this looks at it.
 */
export async function brokenRules(page: Page): Promise<string[]> {
  await expect.poll(() => fades(page, 'opacity')).toBe(false);
  const { violations, incomplete } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const places = (nodes: { target: unknown[] }[]) => nodes.map(({ target }) => target.join(' '));
  const unsure = incomplete.map(({ id, nodes }) => ({ id, nodes: nodes.filter((node) => !isDecided(id, node)) }));
  const isAboutColour = ({ id }: { id: string }) => id === 'color-contrast';
  const controls = (await page.locator('body').ariaSnapshot()).split('\n');
  return [
    ...violations.map(({ id, nodes }) => `${id}: ${places(nodes).join(', ')}`),
    ...unsure
      .filter((rule) => !isAboutColour(rule) && rule.nodes.length > 0)
      .map(({ id, nodes }) => `axe cannot decide ${id}: ${places(nodes).join(', ')}`),
    ...controls.filter((line) => STRAY_SPACE.test(line)).map((line) => `a stray space in ${line.trim()}`),
    ...(await paleWords(page, unsure.filter(isAboutColour).flatMap(({ nodes }) => places(nodes)))),
  ];
}

/**
 * Keeps the models away, for a test that needs no hall. On every page with a car they stay on their way for ever: where
 * the hall did not load, nothing turns the car.
 */
export async function withoutModels(page: Page): Promise<void> {
  await page.route('**/models/**', (route) => (/\/(cars|rows)\b/.test(page.url()) ? undefined : route.abort()));
}

/**
 * Which of these parts of the page leave the window, and which lie on one another, in words.
 *
 * In a new window the page first measures what its panels cover, and puts what lies on the picture beside them one or
 * two frames later. So this waits until nothing has moved for three frames.
 *
 * @param parts The name of each part, and what finds it.
 * @param scrolls Whether the page may scroll down to them, as it does in a low window.
 */
export const misplaced = (page: Page, parts: Record<string, string>, scrolls = false): Promise<string[]> =>
  page.evaluate(async ([parts, scrolls]) => {
    const measure = () =>
      Object.entries(parts).map(([name, selector]) => ({
        name,
        box: document.querySelector(selector)!.getBoundingClientRect(),
      }));
    let boxes = measure();
    for (let still = 0; still < 3; ) {
      await new Promise(requestAnimationFrame);
      const next = measure();
      still = JSON.stringify(next) === JSON.stringify(boxes) ? still + 1 : 0;
      boxes = next;
    }
    const lowest = scrolls ? document.documentElement.scrollHeight : innerHeight;
    const found = boxes
      .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > lowest)
      .map(({ name, box: { left, top, right, bottom } }) => {
        const [from, to] = [[left, top], [right, bottom]].map((corner) => corner.map(Math.round).join(', '));
        return `${name} leaves the window (${from} to ${to})`;
      });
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
  }, [parts, scrolls] as const);

/**
 * What the words in the place of the 3D picture touch in the hall, on a laptop, on phones and in the smallest windows:
 * the last two are phones at a zoom of 200%. A low window scrolls down to the dial, but the words stay where they are.
 */
export async function wordsTouchInTheHall(page: Page): Promise<string[]> {
  const parts = {
    'The words': 'app-showroom-canvas p',
    'the bar': 'app-top-bar header',
    'the dial': 'app-dial',
  };
  const found: string[] = [];
  for (const [width, height] of [
    ...[[1366, 650], [390, 664], [320, 568], [320, 420]],
    ...[[750, 331], [568, 232], [240, 426], [195, 332], [180, 320]],
  ]) {
    await page.setViewportSize({ width, height });
    const wrong = await misplaced(page, parts, height <= 512);
    found.push(...wrong.map((words) => `${words} at ${width} × ${height}`));
  }
  return found;
}

/** What the 3D engine tells about itself as window.__showroom (docs/testing.md). */
export interface ShowroomState {
  place: { at: string; position?: number; slug?: string; view?: { code: string } } | null;
  arrived: boolean;
  /** The state of the camera rig, as docs/engine.md names them. */
  rig: string;
  /** Where the camera is, in metres, to the millimetre. */
  eye: number[] | null;
  /** How far the gate stands open, from 0 to 1. */
  gate: number | null;
  /** The height of the picture in degrees. */
  lens: number;
  /** How far the camera opens: 8 outside, 2 in the hall, 1 at a car. */
  exposure: number;
  /**
   * The part of the canvas that the camera keeps free of the car, in pixels from its edges: what the bar and the
   * panels of the page cover, at most 60% of its width and three quarters of its height.
   */
  covered: { top: number; right: number; bottom: number };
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
   * The light wall behind each car: how its name came out, how brightly it glows from 0 to 1, how far it has stepped
   * back behind its car from 0 to 1, its colour, where its name stands (its size, 1 as it was drawn, and how far it
   * moved along the wall) and how much of the name the picture shows where no panel covers it, from 0 to 1.
   */
  walls: {
    bay: string;
    text: string;
    nameShare: number;
    typeface: string;
    open: number;
    behind: number;
    color: string;
    name: { scale: number; offsetM: number };
    nameSeen: number | null;
  }[];
  problems: string[];
}

/** Empty as long as no page has asked for the hall. */
export const showroom = (page: Page): Promise<ShowroomState | undefined> =>
  page.evaluate(() => (window as { __showroom?: ShowroomState }).__showroom);

/** The colour of a car's paint and of its light wall, as the engine shows them. A colour glides there in 0.6 s. */
export async function looks(page: Page, { slug, bay }: Car): Promise<{ paint?: string; wall?: string }> {
  const state = await showroom(page);
  return {
    paint: state?.colors[slug]?.['Body_Paint'],
    wall: state?.walls.find((wall) => wall.bay === bay)?.color,
  };
}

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
 * Waits until the camera stands at a place like this one, and until these models have come (modelsAt in catalogue.ts).
 * Readying the detailed ones without a graphics card keeps the page busy for seconds, and what the API answers
 * meanwhile shows only after that.
 */
export async function standsInDetail(page: Page, place: object, models: string[]): Promise<void> {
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

/** What the engine showed in a frame: whether it stood at its place, its camera, and how far the gate was open. */
export type Frame = Pick<ShowroomState, 'arrived' | 'rig' | 'eye' | 'gate'>;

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
        const { arrived, rig, eye, gate } = state;
        frames.push({ arrived, rig, eye, gate });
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

/**
 * Waits until everything has loaded and stands still: the engine draws no more frames, and nothing on the page fades in
 * or out.
 */
export async function atRest(page: Page): Promise<void> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const frames = (await showroom(page))?.frames ?? -1;
        const resting = frames === last && !(await fades(page));
        last = frames;
        return resting;
      },
      { intervals: [500] },
    )
    .toBe(true);
}

/**
 * Whether something on the page still moves or fades. Two things never end, so they do not count: the sign for waiting,
 * which turns for ever, and what goes with the scrolling and not with the time.
 *
 * @param only One property, such as `opacity`, when nothing counts that leaves it alone.
 */
export const fades = (page: Page, only?: string) =>
  page.evaluate(async (only) => {
    // Asked within a frame. Between two of them Safari's engine calls a fade over as soon as its time is up, while its
    // style is still what the last frame made of it. Without a graphics card the next one can take a second and more.
    await new Promise(requestAnimationFrame);
    // In a new window, what goes by the size of its container gets its styles only with the layout.
    document.body.getBoundingClientRect();
    return document
      .getAnimations()
      .filter(({ timeline }) => timeline === document.timeline)
      .filter(({ effect }) => !only || (effect as KeyframeEffect).getKeyframes().some((frame) => only in frame))
      .some(({ playState, effect }) => playState === 'running' && effect?.getComputedTiming().endTime !== Infinity);
  }, only);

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
