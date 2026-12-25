/**
 * Everything that Angular and the 3D engine share (section 2.5 of PLAN.md). Angular sends commands, the engine
 * answers with events. Neither side imports the other's code, and ESLint checks that.
 */

export type Quality = 'high' | 'medium' | 'low';
export type TargetKind = 'material' | 'node' | 'light' | 'wall' | 'slot';
export type EffectAction =
  'color' | 'texture' | 'visibility' | 'intensity' | 'model-swap' | 'number';

/** One row of OptionEffects: what to change on the car, and how. */
export interface OptionEffect {
  targetKind: TargetKind;
  targetName: string;
  action: EffectAction;
  property: string | null;
  color: string | null;
  number: number | null;
  assetPath: string | null;
}

/** One row of CameraPresets. */
export interface CarView {
  /** 'three-quarter' | 'front' | 'side' | 'rear' | 'top' | 'detail' */
  code: string;
  /** 0 looks straight at the light wall, positive turns towards the car's nose. */
  azimuthDeg: number;
  elevationDeg: number;
  distanceM: number;
  targetHeightM: number;
  fovDeg: number;
  /**
   * For a view of the wheels: how far the front axle lies from the middle of the car, towards its nose. Where the free
   * picture is too narrow for both wheels, the camera is to look at the front one. 0 in every other view.
   */
  alongM: number;
}

export interface BayCar {
  anchor: string;
  slug: string;
  assetFolder: string;
  wallText: string;
  effects: readonly OptionEffect[];
}

export type Destination =
  | { at: 'entrance' }
  /** 0 = doors, 1 = first bay, 2 = second bay. 1.5 lies halfway between them. */
  | { at: 'hall'; position: number }
  | { at: 'car'; slug: string; view: CarView }
  | { at: 'configure'; slug: string; view: CarView };

export interface EngineEvents {
  progress: { loaded: number; total: number };
  departed: Destination;
  arrived: Destination;
  /** The same unit as in Destination. It moves the needle on the dial. */
  hallPosition: number;
  /**
   * The way in from the street. It waits until the hall is on the screen, plays, and is over when the camera has landed
   * in the hall, or when the visitor skips it or goes somewhere else.
   */
  opening: 'waiting' | 'playing' | 'over';
  /** The engine reports, Angular decides. */
  clicked: { thing: 'doors' } | { thing: 'car'; slug: string };
  /**
   * The engine is on this level now: "slow" when it changed it by itself because of its frames, to a lower level or,
   * when none was faster, back to the one that it came from (section 2.4 of PLAN.md). "lost" after the graphics card
   * had dropped everything: there is a picture again, or the loading goes on if there was none yet.
   */
  quality: { level: Quality; reason: 'start' | 'slow' | 'visitor' | 'lost' };
  /**
   * "context-lost": the graphics card has dropped everything that it held for the page, and with it the picture, as a
   * phone does that runs out of memory. The picture comes back, one level lower, and the event "quality" says when.
   * "context-gone": it does not come back.
   */
  problem: {
    kind: 'missing-target' | 'model-failed' | 'context-lost' | 'context-gone';
    detail: string;
  };
  /** Only for the ?perf panel, from an engine started to measure: what the frames of the last second cost. */
  measured: {
    /** The middle frame time and the longest, in ms. */
    frameMs: number;
    slowestFrameMs: number;
    /** How long the graphics card worked on a frame, in ms. Empty where the browser cannot measure it. */
    graphicsMs: number | null;
    /** In the last frame, all passes together. */
    drawCalls: number;
    triangles: number;
    /** How many pixels the graphics card draws. The level limits them, and the page stretches the picture. */
    pixels: { width: number; height: number };
  };
  /** Only for the ?bench tour, from an engine started to measure: one frame after the other. */
  frame: {
    /** How long it was on the screen, in ms. */
    ms: number;
    /** Whether a detailed model was on its way meanwhile, or was drawn for the first time. */
    loading: boolean;
  };
}

export interface ShowroomEngine {
  /** Called again with the same cars, it fetches only what is missing. */
  load(cars: readonly BayCar[]): Promise<void>;
  /** From the entrance to the hall it plays the opening. */
  goTo(destination: Destination, how?: 'fly' | 'cut'): void;
  /** Ends the opening at its last picture, at any moment. Without an opening it does nothing. */
  skipOpening(): void;
  applyEffects(slug: string, effects: readonly OptionEffect[]): void;
  /** The space that the panel takes. */
  setCoveredArea(pixels: { right: number; bottom: number }): void;
  /** On "auto" the engine chooses: the level of the device, and a lower one when that is too slow. */
  setQuality(level: Quality | 'auto'): void;
  /**
   * How the camera moves from now on: it flies, or it cuts with a short fade for a visitor who asked for less
   * motion. The visitor's own steps through the hall follow it, and so does `goTo` without a `how`.
   */
  setMoveStyle(how: 'fly' | 'cut'): void;
  /**
   * Fades every light wall up or down, for the ?perf panel. From milestone 6 on the engine also fades them by
   * itself, as the visitor goes from car to car (section 2.4 of PLAN.md).
   */
  setLightWalls(lit: boolean): void;
  /** The answer is a function that stops the listening. */
  on<K extends keyof EngineEvents>(type: K, listener: (event: EngineEvents[K]) => void): () => void;
  dispose(): void;
}
