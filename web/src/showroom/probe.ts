import { Destination, Quality } from './contract';
import { FloorKind } from './stage/floor';

/** What the engine tells the browser tests about itself (section 2.10 of PLAN.md). */
export interface ShowroomState {
  /** Where the visitor is, or is going. Empty before the first move. */
  place: Destination | null;
  arrived: boolean;
  hallPosition: number;
  quality: Quality;
  /** Frames drawn since the start. In a hall that stands still the number stays. */
  frames: number;
  memory: { geometries: number; textures: number };
  /** The model files in the picture, sorted, for example "stand-in/v1/hero.glb". */
  models: string[];
  /**
   * The floor, and what its mirror image shows to the visitor, by the names of the layers: "hall", "cars",
   * "lamps". Empty until the hall is there.
   */
  floor: { kind: FloorKind; mirrors: string[] } | null;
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
