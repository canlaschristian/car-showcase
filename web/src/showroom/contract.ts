/**
 * Everything that Angular and the 3D engine share (docs/engine.md). Angular sends commands, the engine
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
   * For a view of the wheels: how far the front axle lies from the middle of the car, towards its nose. Its lens follows
   * the wheels: both of them, or the front one where the free picture is too narrow for two. 0 in every other view.
   */
  alongM: number;
}

/** How a visitor has turned and zoomed the car at which the camera stands. */
export interface Turned {
  /** As in CarView. */
  azimuthDeg: number;
  elevationDeg: number;
  /** 0 is the lens of the view, 1 the narrowest. */
  zoom: number;
}

/** Where a button turns the car. To the left and right as a finger does: "right" moves its near side to the right. */
export type Turn = 'left' | 'right' | 'higher' | 'lower' | 'closer' | 'farther';

export interface BayCar {
  anchor: string;
  slug: string;
  assetFolder: string;
  wallText: string;
  effects: readonly OptionEffect[];
}

/**
 * The space that the page takes of the picture, in CSS pixels from the edges: a bar on top, a panel on the right, or one
 * along the bottom. The car stands in the middle of the rest.
 */
export interface CoveredArea {
  top: number;
  right: number;
  bottom: number;
}

export type Destination =
  | { at: 'entrance' }
  /** 0 = doors, 1 = first bay, 2 = second bay. 1.5 lies halfway between them. */
  | { at: 'hall'; position: number }
  /** With "turned" the car stands as the visitor had turned it: the way back from a view of a part of it. */
  | { at: 'car'; slug: string; view: CarView; turned?: Turned }
  | { at: 'configure'; slug: string; view: CarView; turned?: Turned };

/** What a click in the picture opens: a car, or from the street the hall. */
export type Goal = { thing: 'doors' } | { thing: 'car'; slug: string };

/** How many bytes of a file come over the line, by its name below /models/, such as "hall/v3/hall.glb". */
export type FileSizes = Readonly<Record<string, number>>;

export interface EngineEvents {
  /**
   * How much has come of the files that the picture needs for which the visitor waits, in bytes. The total is 0 while
   * nobody knows it.
   */
  progress: { loaded: number; total: number };
  /**
   * Whether the visitor waits for the picture of the place that the page asked for, because files are missing or the
   * graphics card gets them ready: from the start until the first picture, and again when they go on to cars that have
   * not come yet.
   */
  waiting: boolean;
  departed: Destination;
  arrived: Destination;
  /**
   * The picture looks as it will stay, once after each arrival: the car at which the visitor stands is detailed, unless
   * its detailed model did not come, and the light walls are as bright as they get. Until then a still picture may
   * stand before the canvas, which shows the same from the start.
   */
  complete: Destination;
  /** The same unit as in Destination. It moves the needle on the dial. */
  hallPosition: number;
  /**
   * The way in from the street. It waits until the hall is on the screen, plays, and is over when the camera has landed
   * in the hall, or when the visitor skips it or goes somewhere else.
   */
  opening: 'waiting' | 'playing' | 'over';
  /**
   * From where a car is seen: when the camera has arrived at it, and whenever the visitor turns or zooms it. A button
   * gives the camera a way to go, and this tells its end.
   */
  turned: Turned & {
    /** Whether the visitor changed the view, or whether it is as the database stores it. */
    byHand: boolean;
    /** The directions in which it goes no further. */
    ends: readonly Turn[];
  };
  /** The engine reports, Angular decides. */
  clicked: Goal;
  /**
   * What a click would open where the mouse is now, so that the page can say it there. Empty where it opens nothing,
   * while the visitor drags, and while the hall only passes by. A finger points at nothing before it taps.
   */
  pointed: Goal | null;
  /**
   * The engine is on this level now: "slow" when it changed it by itself because of its frames, to a lower level or,
   * when none was faster, back to the one that it came from (docs/engine.md). "lost" after the graphics card
   * had dropped everything: there is a picture again, or the loading goes on if there was none yet.
   */
  quality: { level: Quality; reason: 'start' | 'slow' | 'visitor' | 'lost' };
  /**
   * "context-lost": the graphics card has dropped everything that it held for the page, and with it the picture, as a
   * phone does that runs out of memory. The picture comes back, one level lower, and the event "quality" says when.
   * "context-gone": it does not come back.
   * "flaw": the picture stands, but something in it is missing or came late, such as the name on a light wall. The
   * visitor needs to hear nothing of it.
   */
  problem: {
    kind: 'missing-target' | 'model-failed' | 'context-lost' | 'context-gone' | 'flaw';
    /** What it is about, and why. After "model-failed" the file comes first: "bmw-m3-1986/v1/far.glb: Error: 404". */
    detail: string;
  };
  /**
   * A file that a "model-failed" had named has come after all, because somebody asked for it again: the visitor with
   * "Try again", or the page with newer prices of a car. Once for each file.
   */
  solved: { file: string };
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

/**
 * Two moments of the loading that the engine marks on the browser's clock (`performance.mark`), once in a visit:
 * "files" when everything has come that the first picture needs, and "shown" when that picture is on the canvas.
 * Whoever measures finds them there under these names.
 */
export const MARKS = { files: 'longhall files', shown: 'longhall shown' } as const;

/**
 * It draws on a canvas of the page, whose style "touch-action" stays with the page: that says which fingers the browser
 * keeps for itself, to enlarge the page or to scroll it. The engine hears only that they are gone.
 */
export interface ShowroomEngine {
  /**
   * Called again with the same cars, it fetches only what is missing. First comes what the place needs where the visitor
   * is: on the street the hall alone, at a car this car too, and in the hall every car.
   *
   * @param sizes Of all files, so that the loading bar knows from the start how much there is to come.
   */
  load(cars: readonly BayCar[], sizes?: FileSizes): Promise<void>;
  /** From the entrance to the hall it plays the opening. */
  goTo(destination: Destination, how?: 'fly' | 'cut'): void;
  /** Ends the opening at its last picture, at any moment. Without an opening it does nothing. */
  skipOpening(): void;
  /**
   * Takes one step through the hall, for buttons beside the wheel, the finger and the arrow keys: on to the next car, or
   * back to the one before. Anywhere else it does nothing.
   */
  walkBy(step: 1 | -1): void;
  /**
   * Turns the car at which the camera stands, for buttons beside the drag, in degrees: positive to the right, as a
   * finger that goes to the right turns it, and up, so that the camera looks from higher. It glides there, or is there
   * at once for a visitor who asked for less motion. Anywhere else it does nothing.
   */
  turnBy(right: number, up: number): void;
  /** Zooms there, for buttons beside the wheel, in its notches: ten go all the way, and positive ones come closer. */
  zoomBy(notches: number): void;
  applyEffects(slug: string, effects: readonly OptionEffect[]): void;
  setCoveredArea(pixels: CoveredArea): void;
  /** On "auto" the engine chooses: the level of the device, and a lower one when that is too slow. */
  setQuality(level: Quality | 'auto'): void;
  /**
   * How the camera moves from now on: it flies, or it cuts with a short fade for a visitor who asked for less
   * motion. The visitor's own steps through the hall follow it, and so does `goTo` without a `how`.
   */
  setMoveStyle(how: 'fly' | 'cut'): void;
  /**
   * Fades every light wall up or down, for the ?perf panel. The engine also fades them by
   * itself, as the visitor goes from car to car (docs/engine.md).
   */
  setLightWalls(lit: boolean): void;
  /** The answer is a function that stops the listening. */
  on<K extends keyof EngineEvents>(type: K, listener: (event: EngineEvents[K]) => void): () => void;
  dispose(): void;
}
