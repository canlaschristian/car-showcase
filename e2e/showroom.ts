import { expect, Page } from '@playwright/test';

/** What the 3D engine tells about itself as window.__showroom (section 2.10 of PLAN.md). */
export interface ShowroomState {
  place: { at: string; position?: number; slug?: string; view?: { code: string } } | null;
  arrived: boolean;
  hallPosition: number;
  quality: string;
  /** Frames drawn since the start. */
  frames: number;
  memory: { geometries: number; textures: number };
  /** The model files in the picture, sorted. */
  models: string[];
  /** The floor, and the layers that its mirror image shows: "hall", "cars", "lamps". Empty before the hall. */
  floor: { kind: 'polished' | 'matte' | 'cars'; mirrors: string[] } | null;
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

/** Collects what goes wrong on a page, so that a test can expect nothing. */
export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}
