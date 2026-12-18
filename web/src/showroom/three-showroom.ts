import { Color, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { listenToVisitor } from './camera/hall-input';
import { HallPath } from './camera/hall-path';
import { HallWalk } from './camera/hall-walk';
import { BayCar, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';
import { exposeState, ShowroomState } from './probe';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { Light, Painter, webglPainter } from './render/painter';
import { createStageKit, StageKit } from './render/stage-kit';
import { watchSize } from './render/watch-size';
import { Floor } from './stage/floor';
import { Hall } from './stage/hall';
import { DETAILED_CAR } from './stage/layers';
import { loadGlb, LoadModel } from './stage/load-model';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';
const HALL_FILE = 'hall/v1/hall.glb';

/** How strongly the picture of the lamps lights the hall. With 2 the walls are about as bright as in the video. */
const LIGHT_STRENGTH = 2;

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
  /** Fetches a model file. */
  loadModel: LoadModel;
}

/** The hall with everything that exists only once it is loaded. */
interface Stage {
  hall: Hall;
  floor: Floor;
  path: HallPath;
  walk: HallWalk;
  light: Light;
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
  private readonly loadModel: LoadModel;
  private readonly stopWatching: () => void;
  private readonly stopListening: () => void;
  private readonly hideState: () => void;

  private level: Quality;
  /** What the level changes: bloom, the floor's mirror image, the glow of the strips, the detailed car. */
  private kit: StageKit;
  private levelAnnounced = false;
  /** Empty while the canvas is hidden. */
  private canvasSize: { width: number; height: number } | null = null;
  private sizeIsNew = false;
  private place: Destination | null = null;
  private arrived = false;
  private hallPosition = 0;
  /** Empty until the hall is loaded. */
  private stage: Stage | null = null;
  /** The download of the hall that is under way. */
  private fetching: Promise<void> | null = null;
  /** Ends the frames that follow one another while the visitor moves. Empty while everything stands still. */
  private endMoving: (() => void) | null = null;
  private frames = 0;
  private readonly problems: string[] = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, parts: Partial<ShowroomParts> = {}) {
    this.level = parts.quality ?? 'high';
    this.kit = createStageKit(this.level);
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.loadModel = parts.loadModel ?? loadGlb;
    this.painter = (parts.painter ?? webglPainter)(canvas);
    this.painter.setBloom(this.kit.bloom);
    this.loop = new FrameLoop((elapsedMs) => this.frame(elapsedMs), parts.clock ?? browserClock);

    this.scene.background = new Color(NIGHT);
    this.camera.position.set(0, 1.9, 0);
    // The visitor sees the hall and the one detailed car. The floor's mirror image shows a simpler copy of it.
    this.camera.layers.enable(DETAILED_CAR);

    this.stopWatching = (parts.watchSize ?? watchSize)(canvas, (width, height) => {
      this.canvasSize = width > 0 && height > 0 ? { width, height } : null;
      this.sizeIsNew = true;
      this.loop.invalidate();
    });
    this.stopListening = listenToVisitor(canvas, {
      push: (by) => this.walk((walk) => walk.push(by)),
      step: (direction) => this.walk((walk) => walk.step(direction)),
    });
    this.hideState = exposeState(() => this.state());
  }

  /** It never fails: what could not be loaded is reported as a "problem", and the next call tries again. */
  async load(cars: readonly BayCar[]): Promise<void> {
    void cars; // The cars follow in the next task.

    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.events.emit('quality', { level: this.level, reason: 'start' });
    }
    if (!this.stage) {
      this.fetching ??= this.fetchHall().finally(() => (this.fetching = null));
      await this.fetching;
    }
    this.arriveWhenLoaded();
  }

  /** Cuts to the place. The flight between two places follows in milestone 5. */
  goTo(destination: Destination): void {
    this.place = destination;
    this.arrived = false;
    this.events.emit('departed', destination);

    const walk = this.stage?.walk;
    // A glide that is under way ends here: the visitor is where the cut puts them.
    walk?.cutTo(destination.at === 'hall' ? destination.position : walk.position);
    this.endMoving?.();
    this.endMoving = null;
    if (destination.at === 'hall') {
      // Before the hall is there, nobody knows where it ends. The position is corrected when it comes.
      this.hallPosition = walk?.position ?? destination.position;
      this.aimCamera();
      this.events.emit('hallPosition', this.hallPosition);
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
    this.useKit(createStageKit(this.level));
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
    this.stopListening();
    this.hideState();
    this.events.clear();
    this.stage?.light.dispose();
    this.stage?.floor.dispose();
    this.stage?.hall.dispose();
    this.stage = null;
    this.painter.dispose();
  }

  private async fetchHall(): Promise<void> {
    let file;
    try {
      file = await this.loadModel(MODELS + HALL_FILE, (loaded, total) =>
        this.events.emit('progress', { loaded, total }),
      );
    } catch {
      this.report('model-failed', HALL_FILE);
      return;
    }
    const hall = new Hall(file, (name) => this.report('missing-target', name));
    if (this.disposed) {
      // The visitor left the page while the file was on its way.
      hall.dispose();
      return;
    }
    const path = new HallPath(
      hall.camera,
      hall.bays.map((bay) => bay.side),
    );
    const walk = new HallWalk(path.last);
    const floor = new Floor(hall.ground);
    this.stage = { hall, floor, path, walk, light: this.lightOf(hall) };
    this.scene.add(hall.root, floor.mesh);
    this.useKit(this.kit);
    this.scene.environment = this.stage.light.texture;
    this.scene.environmentIntensity = LIGHT_STRENGTH;

    walk.cutTo(this.hallPosition);
    this.walkedTo(walk.position);
    this.loop.invalidate();
  }

  /** The picture of strips and panels that lights the hall, seen from its middle at the height of the eye. */
  private lightOf(hall: Hall): Light {
    const lamps = new Scene();
    // The same shapes a second time, because an object can only be in one scene. They share their memory.
    for (const bank of [hall.strips, hall.panels]) {
      const copy = new Mesh(bank.mesh.geometry, bank.mesh.material);
      copy.name = bank.mesh.name;
      lamps.add(copy);
    }
    const middle = hall.ground.getCenter(new Vector3()).setY(hall.camera.doors.y);
    return this.painter.makeLight(lamps, middle);
  }

  /** Applies what a quality level changes. The new size of the mirror image follows with the next picture. */
  private useKit(kit: StageKit): void {
    this.kit = kit;
    this.painter.setBloom(kit.bloom);
    if (this.stage) {
      this.stage.floor.show(this.camera, kit.mirror.shows);
      this.stage.hall.glow.visible = kit.paintedGlow;
    }
    this.sizeIsNew = true;
    this.loop.invalidate();
  }

  /** A visitor who waits for the hall must not be told "arrived" while the picture is still empty. */
  private arriveWhenLoaded(): void {
    if (this.stage && this.place && !this.arrived && !this.disposed) {
      this.arrived = true;
      this.events.emit('arrived', this.place);
    }
  }

  /** Lets the wheel, a drag or a key move the visitor. Only in the hall, and only once it is there. */
  private walk(move: (walk: HallWalk) => void): void {
    if (!this.stage || this.place?.at !== 'hall') {
      return;
    }
    const { walk } = this.stage;
    move(walk);
    this.walkedTo(walk.position);
    if (walk.moving) {
      this.endMoving ??= this.loop.keepRunning();
    }
    this.loop.invalidate();
  }

  /** The visitor is at a hall position now: move the camera, and tell the dial if the place is new. */
  private walkedTo(position: number): void {
    const moved = position !== this.hallPosition;
    this.hallPosition = position;
    this.aimCamera();
    if (moved) {
      this.events.emit('hallPosition', position);
    }
  }

  /** Puts the camera where the hall position says. Until the hall is there, it waits in the doorway. */
  private aimCamera(): void {
    if (this.stage) {
      const pose = this.stage.path.poseAt(this.hallPosition);
      this.camera.position.copy(pose.at);
      this.camera.quaternion.copy(pose.quaternion);
    }
  }

  private frame(elapsedMs: number): void {
    const walk = this.stage?.walk;
    if (walk && this.endMoving) {
      if (walk.advance(elapsedMs)) {
        this.walkedTo(walk.position);
      }
      if (!walk.moving) {
        // The visitor stands still: the hall rests, and this is the place where they are now.
        this.endMoving();
        this.endMoving = null;
        this.place = { at: 'hall', position: walk.position };
      }
    }
    this.draw();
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
      const pixelRatio = pixelRatioFor(width, height, this.deviceRatio(), this.level);
      this.painter.resize({ width, height, pixelRatio });
      // As many pixels as the canvas gets: Three.js rounds down too.
      this.stage?.floor.fit(
        Math.floor(width * pixelRatio),
        Math.floor(height * pixelRatio),
        this.kit.mirror.share,
      );
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    this.painter.paint(this.scene, this.camera);
    this.frames++;
  }

  private report(kind: EngineEvents['problem']['kind'], detail: string): void {
    this.problems.push(`${kind}: ${detail}`);
    this.events.emit('problem', { kind, detail });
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
