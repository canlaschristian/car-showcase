import { Color, PerspectiveCamera, Scene } from 'three';
import { BayCar, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';
import { exposeState, ShowroomState } from './probe';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { Painter, webglPainter } from './render/painter';
import { watchSize } from './render/watch-size';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** What the engine takes from the browser. Tests hand in their own parts. */
export interface ShowroomParts {
  /** The level to start on. */
  quality: Quality;
  painter: (canvas: HTMLCanvasElement) => Painter;
  clock: FrameClock;
  /** Pixels of the screen per CSS pixel. */
  deviceRatio: () => number;
  /** Reports the size of the canvas on the page, now and after every change. The answer stops it. */
  watchSize: (
    canvas: HTMLCanvasElement,
    report: (width: number, height: number) => void,
  ) => () => void;
}

/** The engine that draws the hall with Three.js. Angular sees only the eight methods of ShowroomEngine. */
export class ThreeShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private readonly scene = new Scene();
  /** The lens of the hall is 38 degrees, and the eye is 1.9 m above the floor (section 3.3 of PLAN.md). */
  private readonly camera = new PerspectiveCamera(38, 1, 0.1, 200);
  private readonly painter: Painter;
  private readonly loop: FrameLoop;
  private readonly deviceRatio: () => number;
  private readonly stopWatching: () => void;
  private readonly hideState: () => void;

  private level: Quality;
  private levelAnnounced = false;
  /** Empty while the canvas is hidden. */
  private canvasSize: { width: number; height: number } | null = null;
  private sizeIsNew = false;
  private place: Destination | null = null;
  private arrived = false;
  private loaded = false;
  private hallPosition = 0;
  private frames = 0;
  private readonly problems: string[] = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, parts: Partial<ShowroomParts> = {}) {
    this.level = parts.quality ?? 'high';
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.painter = (parts.painter ?? webglPainter)(canvas);
    this.loop = new FrameLoop(() => this.draw(), parts.clock ?? browserClock);

    this.scene.background = new Color(NIGHT);
    this.camera.position.set(0, 1.9, 0);

    this.stopWatching = (parts.watchSize ?? watchSize)(canvas, (width, height) => {
      this.canvasSize = width > 0 && height > 0 ? { width, height } : null;
      this.sizeIsNew = true;
      this.loop.invalidate();
    });
    this.hideState = exposeState(() => this.state());
  }

  load(cars: readonly BayCar[]): Promise<void> {
    void cars; // The hall and its cars follow in the next tasks.

    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.events.emit('quality', { level: this.level, reason: 'start' });
    }
    this.loaded = true;
    this.arriveWhenLoaded();
    return Promise.resolve();
  }

  /** Cuts to the place. The flight between two places follows in milestone 5. */
  goTo(destination: Destination): void {
    this.place = destination;
    this.arrived = false;
    this.events.emit('departed', destination);

    if (destination.at === 'hall') {
      this.hallPosition = destination.position;
      this.events.emit('hallPosition', destination.position);
    }
    this.loop.invalidate();
    this.arriveWhenLoaded();
  }

  skipOpening(): void {
    // The opening follows in milestone 8.
  }

  applyEffects(): void {
    // Options follow in milestones 4 and 6.
  }

  setCoveredArea(): void {
    // The panel follows in milestone 6.
  }

  /** Until milestone 9 the engine does not choose a level by itself, so "auto" means High. */
  setQuality(level: Quality | 'auto'): void {
    this.level = level === 'auto' ? 'high' : level;
    this.sizeIsNew = true;
    this.loop.invalidate();
    this.events.emit('quality', {
      level: this.level,
      reason: level === 'auto' ? 'start' : 'visitor',
    });
  }

  on<K extends keyof EngineEvents>(
    type: K,
    listener: (event: EngineEvents[K]) => void,
  ): () => void {
    return this.events.on(type, listener);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.loop.stop();
    this.stopWatching();
    this.hideState();
    this.events.clear();
    this.painter.dispose();
  }

  /** A visitor who waits for the hall must not be told "arrived" while the picture is still empty. */
  private arriveWhenLoaded(): void {
    if (this.loaded && this.place && !this.arrived) {
      this.arrived = true;
      this.events.emit('arrived', this.place);
    }
  }

  private draw(): void {
    if (!this.canvasSize) {
      return;
    }
    if (this.sizeIsNew) {
      // Only now, and not when the size was reported: a new size empties the canvas, and the browser would
      // show that empty picture for one frame.
      this.sizeIsNew = false;
      const { width, height } = this.canvasSize;
      this.painter.resize({
        width,
        height,
        pixelRatio: pixelRatioFor(width, height, this.deviceRatio(), this.level),
      });
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    this.painter.paint(this.scene, this.camera);
    this.frames++;
  }

  private state(): ShowroomState {
    return {
      place: this.place,
      arrived: this.arrived,
      hallPosition: this.hallPosition,
      quality: this.level,
      frames: this.frames,
      memory: this.painter.memory(),
      problems: this.problems,
    };
  }
}
