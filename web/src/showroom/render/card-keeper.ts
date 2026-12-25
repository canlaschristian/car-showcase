import { Mesh, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Quality } from '../contract';
import { Problems } from '../problems';
import { Chores, Work } from './chores';
import { pixelRatioFor } from './drawing-size';
import { FrameLoop } from './frame-loop';
import { Light, Painter, webglPainter } from './painter';
import { createStageKit, StageKit } from './stage-kit';
import { levelBelow, StepDown } from './step-down';
import { watchCard } from './watch-card';

/** When the browser has not brought the graphics card back after so long, in ms, it does not bring it back at all. */
const CARD_BACK_WITHIN_MS = 10_000;

/** What the picture takes from the browser and from the address. */
export interface CardParts {
  /** The level to stay on. Without one, the engine chooses it (section 2.4 of PLAN.md). */
  quality: Quality;
  /** The level that this device needed at an earlier visit. The engine starts there and goes on choosing. */
  startOn: Quality;
  /** Whether the visitor uses a finger and no mouse, as on a phone or a tablet. */
  touch: boolean;
  /** Draws frame after frame and reports what the frames cost, for the ?perf panel. */
  measure: boolean;
  painter: (canvas: HTMLCanvasElement) => Painter;
  /** Pixels of the screen per CSS pixel. */
  deviceRatio: () => number;
}

/** What the keeper of the graphics card asks the rest of the engine for. */
export interface CardHelp {
  /** The canvas in CSS pixels. */
  screen(): { width: number; height: number };
  /** The picture is drawn on another level now. What else depends on it follows. */
  followLevel(before: StageKit): void;
  /** The card has dropped everything. Whatever waits for it is given up, and done anew once it is back. */
  lost(): void;
  /** The card is back, empty. */
  back(): void;
  /** Frames follow one another from now on, until no part of the engine is busy any more. */
  run(): void;
}

/** The graphics card has dropped everything that it held for the page, and the engine waits for it. */
interface Away {
  /** The level on which that happened. */
  level: Quality;
  waitedMs: number;
  /** Comes when the card is back, or when the visitor has left. */
  over: Promise<void>;
  tell: () => void;
  /** Why it did not stay, when it came back for a moment only. */
  cause?: unknown;
}

/**
 * Keeps the graphics card: the painter that draws with it, the level of the picture (section 2.4 of PLAN.md), and the
 * work that has to be done there before something is drawn. When the card drops everything, it waits for it, and goes on
 * one level lower.
 */
export class CardKeeper {
  private readonly makePainter: () => Painter;
  /** Another one takes its place when the card has dropped everything. */
  private painterNow: Painter;
  private readonly deviceRatio: () => number;
  private readonly stopWatching: () => void;
  private readonly touch: boolean;
  private readonly measures: boolean;
  private levelNow: Quality;
  private kitNow: StageKit;
  /** Whether the engine chooses the level: not when the visitor or the address did, nor while it is measured. */
  private choosesLevel: boolean;
  private readonly stepDown: StepDown;
  /** Whether the frame before was drawn with nothing else to do. Only then its time says how fast the level is. */
  private steady = false;
  /** Whether frames come only to show how fast the level is. */
  private trying = false;
  private sizeIsNew = false;
  /** Shapes with the shaders that are needed first. */
  private samples: readonly Mesh[] = [];
  /** The work that needed no file (doEarly). */
  private early: Promise<unknown> = Promise.resolve();
  /** A picture without light, which whatever mirrors takes until there is a real one. */
  private noLight: Light | null = null;
  /** Empty while the card is there. */
  private away: Away | null = null;
  /** Whether the card dropped everything on the lowest level before. The engine tries that level only twice. */
  private lostOnLow = false;
  /** Whether the card does not come back. Then there is no frame any more. */
  private gone = false;
  private disposed = false;

  /** @param eye The camera through which every picture is drawn. */
  constructor(
    canvas: HTMLCanvasElement,
    parts: Partial<CardParts>,
    private readonly scene: Scene,
    private readonly eye: PerspectiveCamera,
    private readonly chores: Chores,
    private readonly loop: FrameLoop,
    private readonly problems: Problems,
    private readonly help: CardHelp,
  ) {
    this.touch = parts.touch ?? usesFinger();
    this.measures = parts.measure ?? false;
    this.levelNow = parts.quality ?? lower(parts.startOn ?? 'high', levelOf(this.touch));
    this.kitNow = createStageKit(this.level, this.touch);
    this.choosesLevel = !parts.quality && !this.measures;
    this.stepDown = new StepDown(this.level, (level) => {
      const { width, height } = help.screen();
      return pixelRatioFor(width, height, this.deviceRatio(), level) ** 2;
    });
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.makePainter = () => {
      const painter = (parts.painter ?? webglPainter)(canvas);
      painter.setBloom(this.kit.bloom);
      if (this.measures) {
        painter.startTiming();
      }
      return painter;
    };
    this.painterNow = this.makePainter();
    this.stopWatching = watchCard(
      canvas,
      () => this.lose(),
      () => this.comeBack(),
    );
  }

  /** What draws now. Nobody keeps it: after a loss there is another one. */
  get painter(): Painter {
    return this.painterNow;
  }

  get level(): Quality {
    return this.levelNow;
  }

  /** What the level changes: bloom, the glow of the lamps, the detailed car. */
  get kit(): StageKit {
    return this.kitNow;
  }

  /** Whether the card has dropped everything, and is not back yet. */
  get isAway(): boolean {
    return this.away !== null;
  }

  /** Comes when the card is back, or when the visitor has left. Empty while the card is there. */
  get whenBack(): Promise<void> | null {
    return this.away?.over ?? null;
  }

  /** Whether it needs the next frame: it waits for the card, or looks how fast the level is. */
  get busy(): boolean {
    return this.isAway || this.trying;
  }

  /**
   * Begins with what needs no file, while the files are on their way: the shaders that draw into pictures before the
   * hall is shown. Each would else be made when it is drawn for the first time, one after another, while the page stands
   * still.
   *
   * @param samples Shapes that are drawn with these shaders.
   */
  begin(samples: readonly Mesh[]): void {
    this.samples = samples;
    this.early = this.chores
      .add(this.doEarly(), 'always')
      .catch((cause: unknown) => this.problems.flaw('the first shaders', cause));
  }

  /** Without it the first pictures wait. */
  private *doEarly(): Work {
    const { painter, scene } = this;
    yield* painter.compile(this.samples, scene, this.eye);
    this.noLight?.dispose();
    this.noLight = painter.makeLight(new Scene(), new Vector3());
    // Whatever mirrors gets the shader now that it will have with a real picture of light.
    scene.environment ??= this.noLight.texture;
  }

  /**
   * Has the shaders of a model made beside the page, while other files are still on their way. If that fails, its first
   * picture waits for them.
   *
   * @param what Its name for the report.
   * @param lend Lets it mirror the picture without light, where it mirrors another one than the scene's own.
   */
  async compile(model: Object3D, what: string, lend?: (noLight: Light) => void): Promise<void> {
    await this.early;
    if (this.disposed || this.away) {
      return;
    }
    if (this.noLight) {
      lend?.(this.noLight);
    }
    const shapes: Mesh[] = [];
    model.traverseVisible((part) => {
      if (part instanceof Mesh) {
        shapes.push(part);
      }
    });
    const work = this.painter.compile(shapes, this.scene, this.eye);
    await this.chores
      .add(work, 'always')
      .catch((cause: unknown) => this.problems.flaw(`the shaders of ${what}`, cause));
  }

  /**
   * Gets a model ready to be drawn without a stop, a piece in each frame. If that fails, it is shown all the same, and
   * its first picture waits.
   */
  async getReady(model: Object3D, what: string, signal?: AbortSignal): Promise<void> {
    // While the card is away, there is nothing to do: what stands in the hall is sent with the rest.
    if (!this.disposed && !this.away) {
      const work = this.painter.getReady(model, this.scene, this.eye);
      await this.chores
        .add(work, 'always', signal)
        .catch((cause: unknown) => this.problems.flaw(`the first picture of ${what}`, cause));
    }
  }

  /** On "auto" the engine starts on the level of this device again, and drops to a lower one when it is too slow. */
  setQuality(level: Quality | 'auto'): void {
    this.choosesLevel = level === 'auto' && !this.measures;
    const next = level === 'auto' ? levelOf(this.touch) : level;
    this.stepDown.startAt(next);
    this.take(next);
  }

  private take(level: Quality): void {
    const before = this.kit;
    this.levelNow = level;
    this.kitNow = createStageKit(level, this.touch);
    this.applyLevel();
    this.help.followLevel(before);
  }

  /** Applies what the level changes in the picture. The new number of pixels follows with the next one. */
  applyLevel(): void {
    this.painter.setBloom(this.kit.bloom);
    this.newSize();
  }

  /** The canvas has another size. The picture gets it when it is drawn the next time. */
  newSize(): void {
    this.sizeIsNew = true;
    this.loop.invalidate();
  }

  /**
   * A frame has passed. When the frames are too slow, the engine goes to a lower level (step-down.ts).
   *
   * @returns Whether it has gone to another one.
   */
  judge(elapsedMs: number): boolean {
    const level =
      this.choosesLevel && elapsedMs > 0 ? this.stepDown.add(elapsedMs, this.steady) : null;
    if (level) {
      this.take(level);
    }
    this.steady = false;
    return level !== null;
  }

  /**
   * A picture was drawn, and the next frame tells how long it took.
   *
   * @param steady Whether nothing else was done in its frame.
   * @param idle Whether the visitor stands on the street, and nothing else is left to do. Nothing moves there while they
   *   read, so no frame says whether the level suits this device, and the rule would learn it in the middle of the
   *   opening. So the street is drawn again and again until the rule knows: for two seconds on a device that is quick
   *   enough.
   */
  watch(steady: boolean, idle: boolean): void {
    this.steady = steady;
    this.trying = idle && this.choosesLevel && !this.stepDown.settled;
    if (this.trying) {
      this.help.run();
    }
  }

  /**
   * Gives the picture a new size, if there is one. Only right before it is drawn, and not when the size is reported: a
   * new size empties the canvas, and the browser would show that empty picture for one frame.
   *
   * @returns Whether it has another size now.
   */
  resize({ width, height }: { width: number; height: number }): boolean {
    const { sizeIsNew } = this;
    if (sizeIsNew) {
      this.sizeIsNew = false;
      const pixelRatio = pixelRatioFor(width, height, this.deviceRatio(), this.level);
      this.painter.resize({ width, height, pixelRatio });
    }
    return sizeIsNew;
  }

  /** @param exposure How far the camera opens up. */
  paint(exposure: number): void {
    this.painter.setExposure(exposure);
    this.painter.paint(this.scene, this.eye);
  }

  /** One more frame has passed without the card. After ten seconds the browser does not bring it back at all. */
  wait(elapsedMs: number): void {
    const { away } = this;
    if (away) {
      away.waitedMs += elapsedMs;
      if (away.waitedMs >= CARD_BACK_WITHIN_MS) {
        this.stopForGood(away.level, away.cause);
      }
    }
  }

  /**
   * The graphics card has dropped everything that it held for the page, as a phone does that runs out of memory: the
   * picture is gone. Until the browser brings the card back, time stands still in the hall.
   *
   * @returns Whether the engine wants it back.
   */
  private lose(): boolean {
    if (this.away) {
      // It had come back for a moment only.
      return !this.gone;
    }
    const { level } = this;
    let tell!: () => void;
    const over = new Promise<void>((resolve) => (tell = resolve));
    this.away = { level, waitedMs: 0, over, tell };
    this.steady = false;
    // The frames count the time.
    this.help.run();
    this.help.lost();
    this.painter.dispose();
    const again = level !== 'low' || !this.lostOnLow;
    this.lostOnLow ||= level === 'low';
    if (again) {
      this.problems.report('context-lost', level);
    } else {
      this.stopForGood(level);
    }
    return again;
  }

  /** The browser has brought the graphics card back, empty: everything is sent again, for the next lower level. */
  private comeBack(): void {
    const { away } = this;
    if (!away || this.gone) {
      return;
    }
    let painter: Painter;
    try {
      painter = this.makePainter();
    } catch (cause) {
      // It has gone again in this very moment, so the waiting goes on, for no longer than it would have.
      away.cause = cause;
      return;
    }
    this.away = null;
    this.painterNow = painter;
    this.begin(this.samples);
    this.sizeIsNew = true;
    // Unless the visitor has chosen another level meanwhile.
    const below = this.level === away.level ? levelBelow(away.level) : null;
    if (below) {
      this.stepDown.startAt(below);
      this.take(below);
    }
    away.tell();
    this.help.back();
  }

  /** There is no picture any more: the graphics card does not come back, or drops everything also on the lowest level. */
  private stopForGood(level: Quality, cause?: unknown): void {
    this.gone = true;
    this.loop.stop();
    this.problems.report('context-gone', cause ? `${level}: ${cause}` : level);
  }

  dispose(): void {
    const { away } = this;
    this.disposed = true;
    this.away = null;
    away?.tell();
    this.stopWatching();
    this.noLight?.dispose();
    if (!away) {
      this.painter.dispose();
    }
  }
}

/** The level that a device starts on: a computer has a mouse and more power than a phone or a tablet. */
const levelOf = (touch: boolean): Quality => (touch ? 'medium' : 'high');

/** The lower one of two levels. */
const lower = (one: Quality, other: Quality): Quality =>
  one === 'low' || other === 'low' ? 'low' : one === 'medium' ? one : other;

/** Whether the first thing that this device points with is a finger. A test browser may not know the question. */
const usesFinger = () =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
