import { RigState } from './camera/rig';
import { CoveredArea, Destination, Quality } from './contract';

/** What the engine tells the browser tests about itself (section 2.10 of PLAN.md). */
export interface ShowroomState {
  /** Where the visitor is, or is going. Empty before the first move. */
  place: Destination | null;
  arrived: boolean;
  hallPosition: number;
  /** The state of the camera rig (section 2.4 of PLAN.md). */
  rig: RigState;
  /** Where the camera stands, in metres. Empty until the hall is there. */
  eye: number[] | null;
  /** How far the glass gate is open, from 0 to 1. Empty until the hall is there. */
  gate: number | null;
  /** The lens in degrees of the free part of the picture. */
  lens: number;
  /** How far the camera opens up where it stands: 8 on the street, 2 in the hall, 1 at a car. */
  exposure: number;
  /**
   * The part of the canvas that the camera keeps free of the car, in pixels from its edges: what the bar and the panels
   * of the page cover, at most 60% of its width and three quarters of its height.
   */
  covered: CoveredArea;
  quality: Quality;
  /** Frames drawn since the start. In a hall that stands still the number stays. */
  frames: number;
  memory: { geometries: number; textures: number };
  /**
   * The model files in the picture, sorted, for example "porsche-911-turbo-1975/v2/hero.glb", with the rims of
   * other cars that a car wears, such as "rims/mesh/v1/rim.glb".
   */
  models: string[];
  /**
   * How much is still on its way: detailed models, and work that is done a piece at a time. 0 once the hall has all
   * that it needs where the visitor is.
   */
  waiting: number;
  /**
   * The colours that the options of each car give its materials, in the model that its bay shows: by the car's slug,
   * then by the name of the material, such as "Body_Paint", as a screen shows them. A colour that glides changes from
   * frame to frame (section 2.10 of PLAN.md).
   */
  colors: Record<string, Record<string, string>>;
  /**
   * The light wall behind each car: its bay, its name, the share of the width that the name takes, the typeface
   * that drew it ("substitute" when it did not come), how brightly it glows from 0 to 1, how far it has stepped back
   * behind its car, from 0 as in the hall to 1 as at the car, and its colour. Then where
   * its name stands: its size, 1 as it was drawn, and how far it moved from the middle of the wall, in metres. And
   * how much of the name the last picture showed in the part that no panel covers, from 0 to 1: empty before the
   * first picture.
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

declare global {
  interface Window {
    __showroom?: ShowroomState;
  }
}

/**
 * Shows the state as window.__showroom. The 3D part is tested through this state and not through pictures,
 * because machines without a graphics card draw slowly and a little differently. Every build has it, because
 * the build that the browser tests use is the one that goes online. It hands out copies, so nothing can change
 * the engine through it.
 *
 * @returns A function that takes it away again.
 */
export function exposeState(read: () => ShowroomState): () => void {
  Object.defineProperty(window, '__showroom', {
    configurable: true,
    get: () => structuredClone(read()),
  });
  return () => {
    delete window.__showroom;
  };
}
