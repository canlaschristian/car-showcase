import { Color, Mesh, Object3D, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { CameraDirector } from './camera/camera-director';
import { HALL_LENS } from './camera/framing';
import { listenToVisitor } from './camera/hall-input';
import { Picker, Sights } from './camera/picker';
import {
  BayCar,
  CoveredArea,
  Destination,
  EngineEvents,
  FileSizes,
  MARKS,
  OptionEffect,
  Quality,
  ShowroomEngine,
} from './contract';
import { Emitter } from './events';
import { Problems } from './problems';
import { colorsOf, exposeState, rounded, ShowroomState, wallOf } from './probe';
import { Chores, Work } from './render/chores';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { FrameMeter } from './render/frame-meter';
import { Pace } from './render/pace';
import { Light, Painter, webglPainter } from './render/painter';
import { createStageKit, StageKit } from './render/stage-kit';
import { levelBelow, StepDown } from './render/step-down';
import { watchCard } from './render/watch-card';
import { watchSize } from './render/watch-size';
import { Bays } from './stage/bay';
import { Downloads } from './stage/downloads';
import { drawFrontSign, DrawSign, FrontSign, SIGN_TEXT, signSpec } from './stage/front-sign';
import { Garage } from './stage/garage';
import { Hall } from './stage/hall';
import { LightDirector } from './stage/light-director';
import { loadGlb, LoadModel, LoadPicture, readPicture } from './stage/load-model';
import { farOf, folderOf, ModelFiles } from './stage/model-files';
import { DrawWall, drawWallPattern } from './stage/wall-pattern';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** The hall that the page loads. A file below /models/ never changes, so a new hall comes in a new folder. */
const HALL_FILE = 'hall/v3/hall.glb';
/**
 * Stands for the hall's pictures of light on the loading screen, until the file of the hall names them, where the page
 * does not know its files. A slash cannot begin the name of a file.
 */
const LIGHT_TO_COME = '/light of the hall';
/**
 * So many pieces of work each frame does: a single one, so that a fast screen shows no picture twice, and many behind
 * the loading screen, where nothing moves.
 */
const PIECES = { shown: 1, loading: 8 };
/** When the browser has not brought the graphics card back after so long, in ms, it does not bring it back at all. */
const CARD_BACK_WITHIN_MS = 10_000;

/** What the engine takes from the browser. Tests hand in their own parts. */
export interface ShowroomParts {
  /** The level to stay on. Without one, the engine chooses it (section 2.4 of PLAN.md). */
  quality: Quality;
  /** The level that this device needed at an earlier visit. The engine starts there and goes on choosing. */
  startOn: Quality;
  /** Whether the visitor uses a finger and no mouse, as on a phone or a tablet. */
  touch: boolean;
  /** Draws frame after frame and reports what the frames cost, for the ?perf panel. */
  measure: boolean;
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
  /** Fetches a picture: the picture of light of a hall whose light Blender baked. */
  loadPicture: LoadPicture;
  /** Draws the shapes of a light wall with the name of its car, once its typeface has come. */
  drawWall: DrawWall;
  /** Draws the sign over the gate, once its typeface has come. */
  drawSign: DrawSign;
}

/** The hall, and the light that Blender baked for it: that of its lamps, and that of its light walls. */
interface HallFiles {
  hall: Hall;
  lamps: Texture | null;
  wallsLight: Texture | null;
}

/** The graphics card has dropped everything that it held for the page, and the engine waits for it. */
interface Away {
  /** The level on which that happened. */
  level: Quality;
  /** Whether everything was there, or on its way there. Otherwise the hall and the cars are still being fetched. */
  sent: boolean;
  waitedMs: number;
  /** Comes when the card is back, or when the visitor has left. */
  over: Promise<void>;
  tell: () => void;
  /** Why it did not stay, when it came back for a moment only. */
  cause?: unknown;
}

/** The engine that draws the hall with Three.js. Angular sees only the methods of ShowroomEngine. */
export class ThreeShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private readonly scene = new Scene();
  /** The camera as Three.js draws with it. The eye is 1.9 m above the floor (section 3.3 of PLAN.md). */
  private readonly eye = new PerspectiveCamera(HALL_LENS, 1, 0.1, 200);
  private readonly canvas: HTMLCanvasElement;
  private readonly picker: Picker;
  private readonly makePainter: () => Painter;
  /** Another one takes its place when the graphics card has dropped everything. */
  private painter: Painter;
  private readonly loop: FrameLoop;
  private readonly deviceRatio: () => number;
  private readonly files: ModelFiles;
  private readonly drawSign: DrawSign;
  private readonly stopWatching: () => void;
  private readonly stopWatchingCard: () => void;
  private readonly stopListening: () => void;
  private readonly hideState: () => void;
  /** Sums up the frames of each second. Only when the engine measures, for the ?perf panel. */
  private readonly meter: FrameMeter | null;

  private readonly touch: boolean;
  private level: Quality;
  /** What the level changes: bloom, the glow of the lamps, the detailed car. */
  private kit: StageKit;
  private levelAnnounced = false;
  /** Whether the engine chooses the level: not when the visitor or the address did, nor while it is measured. */
  private choosesLevel: boolean;
  private readonly stepDown: StepDown;
  /** Whether the frame before was drawn with nothing else to do. Only then its time says how fast the level is. */
  private steady = false;
  private sizeIsNew = false;
  /** What stands in the hall: its bays, with their cars, their light walls and their accent lights. */
  private readonly bays = new Bays();
  /** Lights them. */
  private readonly lights: LightDirector;
  /** Moves the visitor through them. */
  private readonly camera: CameraDirector;
  /** Parks the cars in them. */
  private readonly garage: Garage;
  /** The download of the hall that is under way. */
  private fetching: Promise<void> | null = null;
  /** The sign over the gate. Empty until its typeface has come. */
  private sign: FrontSign | null = null;
  /**
   * What the graphics card or the processor needs longer for than a fast screen shows a picture: it comes in pieces,
   * a few in each frame.
   */
  private readonly chores: Chores;
  /**
   * So many frames still belong to a detailed model that is on its way: those until it has come, and the one that draws
   * it for the first time.
   */
  private loadingFor = 0;
  /** Whether the first picture can be drawn: the hall is on the graphics card, with the cars that stand in it. */
  private ready = false;
  /** A picture without light, which whatever mirrors takes until there is a real one. */
  private noLight: Light | null = null;
  /** The work that needed no file (doEarly). */
  private early: Promise<unknown>;
  /** The way there, once the hall has come with the cars that its first picture shows, and whether it is done. */
  private readying: Promise<void> | null = null;
  private sent = false;
  /** Whether the visitor waits for a picture, as the page knows it. */
  private waited = true;
  /** Empty while the graphics card is there. */
  private away: Away | null = null;
  /** Whether the page has to learn that there is a picture again, once everything is back on the card. */
  private returns = false;
  /** Whether the card dropped everything on the lowest level before. The engine tries that level only twice. */
  private lostOnLow = false;
  /** Whether the card does not come back. Then there is no frame any more. */
  private gone = false;
  /** How much has come of the files that the visitor waits for. */
  private readonly downloads = new Downloads((progress) => this.events.emit('progress', progress));
  /** The files of the hall, as far as somebody has named them: the page, or else the hall's own file. */
  private hallFiles: readonly string[] = [HALL_FILE, LIGHT_TO_COME];
  /** Comes with the last of them. The cars that the first picture does not show wait for it. */
  private hallCame: Promise<unknown> = Promise.resolve();
  /** Whether frames come only to show how fast the level is. */
  private trying = false;
  /** Ends the frames that follow one another. Empty while no part of the engine is busy. */
  private endRunning: (() => void) | null = null;
  /** The pictures drawn so far, and those of them that showed the hall. Before it comes, the scene is empty. */
  private frames = 0;
  private hallFrames = 0;
  private readonly pace = new Pace();
  /** The moments of the loading that have come. */
  private readonly marked = new Set<keyof typeof MARKS>();
  private readonly problems = new Problems((problem) => this.events.emit('problem', problem));
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, parts: Partial<ShowroomParts> = {}) {
    this.canvas = canvas;
    this.picker = new Picker(
      canvas,
      () => this.sights(),
      (thing) => this.events.emit('clicked', thing),
    );
    this.touch = parts.touch ?? usesFinger();
    this.level = parts.quality ?? lower(parts.startOn ?? 'high', levelOf(this.touch));
    this.kit = createStageKit(this.level, this.touch);
    this.choosesLevel = !parts.quality && !parts.measure;
    this.stepDown = new StepDown(this.level, (level) => {
      const { width, height } = this.camera.framing.screen;
      return pixelRatioFor(width, height, this.deviceRatio(), level) ** 2;
    });
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.files = new ModelFiles(
      parts.loadModel ?? loadGlb,
      parts.loadPicture ?? readPicture,
      this.downloads,
      this.problems,
    );
    this.drawSign = parts.drawSign ?? drawFrontSign;
    this.meter = parts.measure ? new FrameMeter() : null;
    this.makePainter = () => {
      const painter = (parts.painter ?? webglPainter)(canvas);
      painter.setBloom(this.kit.bloom);
      if (this.meter) {
        painter.startTiming();
      }
      return painter;
    };
    this.painter = this.makePainter();
    this.loop = new FrameLoop((elapsedMs, draws) => {
      this.frame(elapsedMs, draws);
      this.rest();
    }, parts.clock ?? browserClock);
    this.chores = new Chores(() => this.loop.wake());
    const { bays, scene, chores, loop, problems } = this;
    const drawWall = parts.drawWall ?? drawWallPattern;
    this.lights = new LightDirector(bays, scene, drawWall, chores, loop, problems, {
      camera: () => this.camera,
      isAway: () => this.away !== null,
      makeLight: (shown, from) => this.painter.makeLight(shown, from),
      run: () => this.run(),
    });
    this.camera = new CameraDirector(this.eye, bays, this.lights, this.events, loop, {
      isReady: () => this.ready,
      pictures: () => this.hallFrames,
      run: () => this.run(),
    });
    this.garage = new Garage(bays, this.files, this.lights, chores, loop, problems, {
      isAway: () => this.away !== null,
      isSending: () => this.readying !== null,
      detail: () => this.kit.car,
      compile: (model, what) => this.compile(model, what),
      getReady: (model, what, signal) => this.getReady(model, what, signal),
      paintPicture: (scene, camera, width, height) =>
        this.painter.paintPicture(scene, camera, width, height),
      hall: () => this.fetching,
      reshow: () => this.camera.reshow(),
      goOnLoading: () => this.goOnLoading(),
    });
    this.early = this.beginEarly();
    if (this.meter) {
      // A hall at rest shows nothing to measure. So it is drawn frame after frame, as long as the engine lives.
      this.run();
    }

    this.scene.background = new Color(NIGHT);
    this.eye.position.set(0, 1.9, 0);

    this.stopWatching = (parts.watchSize ?? watchSize)(canvas, (width, height) => {
      this.camera.framing.canvasSize = width > 0 && height > 0 ? { width, height } : null;
      this.sizeIsNew = true;
      this.loop.invalidate();
    });
    this.stopWatchingCard = watchCard(
      canvas,
      () => this.lose(),
      () => this.comeBack(),
    );
    this.stopListening = listenToVisitor(canvas, {
      push: (by) => this.camera.push(by),
      step: (direction, held) => this.camera.step(direction, held),
      turning: () => this.camera.dragsTurn,
      turn: (right, down) => this.camera.drag(right, down, !this.picker.hasMouse),
      zoom: (by) => this.camera.zoom(by, 'at once'),
      click: (x, y) => this.picker.pick(x, y),
      hold: (holding) => {
        this.camera.hold(holding);
        this.picker.showHand();
        // What waited for the visitor to let go goes on in the next frame.
        this.loop.wake();
      },
      over: (point) => {
        this.camera.lookAround(point);
        this.picker.over(point);
      },
    });
    this.hideState = exposeState(() => this.state());
  }

  /** It never fails: what could not be loaded is reported as a "problem", and the next call tries again. */
  async load(cars: readonly BayCar[], sizes: FileSizes = {}): Promise<void> {
    this.bays.cars = cars;
    this.garage.tryAgain();
    this.downloads.know(sizes);
    // The detailed models follow the visitor in every frame, and a hall that stands still has none.
    this.loop.wake();
    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.events.emit('quality', { level: this.level, reason: 'start' });
    }
    if (!this.bays.hall && !this.fetching) {
      // Cars that came before had no hall to stand in.
      for (const bay of this.bays.all) {
        bay.here = false;
      }
      const ofTheHall = Object.keys(sizes).filter((file) => folderOf(file) === folderOf(HALL_FILE));
      this.hallFiles = ofTheHall.length > 0 ? ofTheHall : [HALL_FILE, LIGHT_TO_COME];
      this.countFiles();
      const files = this.fetchHall();
      this.hallCame = files;
      this.fetching = files
        .then((hall) => this.buildHall(hall))
        .finally(() => (this.fetching = null));
    }
    // Together with the hall come the cars that its first picture shows, and then the others, so that they take no
    // part of the line from it: first those next to the visitor. These are the light models. The detailed ones follow
    // the visitor.
    const shows = this.camera.carsHere;
    const parking = this.nearestFirst(shows).map((car) => this.garage.park(car));
    const first = Promise.all([this.hallCame, ...parking.map(({ came }) => came)]);
    const others = this.nearestFirst(cars).filter((car) => !shows.includes(car));
    parking.push(...others.map((car) => this.garage.park(car, first)));
    await Promise.all([this.fetching, ...parking.map(({ shown }) => shown)]);
    await this.readying;
    await Promise.all(parking.map(({ done }) => done));
  }

  /**
   * Goes on with the first picture whenever something has come, or the visitor asks for another place. Once the cars
   * are there that it shows, everything goes to the graphics card, and then it can be drawn.
   */
  private goOnLoading(): void {
    if (!this.bays.hall || this.ready || this.away || this.disposed) {
      return;
    }
    const cars = this.camera.carsHere;
    if (!this.readying && cars.every(({ anchor }) => this.bays.named(anchor).here)) {
      this.mark('files');
      this.readying = this.sendAll();
    } else if (this.sent && this.bays.stand(cars)) {
      this.ready = true;
      this.loop.invalidate();
      if (this.returns) {
        this.returns = false;
        this.events.emit('quality', { level: this.level, reason: 'lost' });
      }
    }
  }

  /**
   * Sends everything to the graphics card, in pieces and behind the loading screen, so that the first picture and the
   * first move find it there.
   */
  private async sendAll(): Promise<void> {
    const done = await this.chores.add(this.everything(), 'always').catch((cause: unknown) => {
      this.problems.flaw('the first picture', cause);
      return true;
    });
    if (done) {
      this.sent = true;
      this.goOnLoading();
    }
    // Otherwise the card has dropped everything on the way, and gets it anew once it is back.
  }

  /** The loading bar counts what the visitor waits for. For the opening that is every car. */
  private countFiles(): void {
    const cars = this.camera.isOpening ? this.bays.cars : this.camera.carsHere;
    this.downloads.waitFor([
      ...this.hallFiles,
      ...cars.map(({ assetFolder }) => farOf(assetFolder)),
    ]);
  }

  /** Tells the page when the visitor begins to wait for the picture that they asked for, and when it is there. */
  private tellWaiting(): void {
    const waits = !this.ready || this.camera.waits;
    if (waits !== this.waited) {
      this.waited = waits;
      this.events.emit('waiting', waits);
    }
  }

  /** Without them the first pictures wait. */
  private beginEarly(): Promise<unknown> {
    return this.chores
      .add(this.doEarly(), 'always')
      .catch((cause: unknown) => this.problems.flaw('the first shaders', cause));
  }

  /**
   * What needs no file, done while the files are on their way: the shaders that draw into pictures before the hall is
   * shown, for a car's shadows, for a light wall and for the pictures of light. Each would else be made when it is drawn
   * for the first time, one after another, while the page stands still.
   */
  private *doEarly(): Work {
    const { scene, eye, painter } = this;
    const samples = [this.garage.lampShadows.sample, this.lights.sampleWall.mesh];
    yield* painter.compile(samples, scene, eye);
    this.noLight?.dispose();
    this.noLight = painter.makeLight(new Scene(), new Vector3());
    // Whatever mirrors gets the shader now that it will have with a real picture of light.
    scene.environment ??= this.noLight.texture;
  }

  /** The hall and the cars, and the pictures that only the graphics card had, when it has dropped them. */
  private *everything(): Work {
    // The light models too that wait behind the detailed ones: they are shown when the visitor walks on.
    this.garage.showLightModels(true);
    try {
      yield* this.painter.getReady(this.scene, this.scene, this.eye);
    } catch (cause) {
      // It is shown all the same, and its first picture waits.
      this.problems.flaw('the first picture', cause);
    } finally {
      this.garage.showLightModels(false);
    }
    yield* this.garage.settleAll();
    yield* this.lights.renewLost();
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
    const sent = this.readying !== null;
    this.away = { level, sent, waitedMs: 0, over, tell };
    // The frames count the time.
    this.run();
    this.ready = false;
    this.readying = null;
    this.sent = false;
    this.camera.lose();
    this.steady = false;
    // The next picture is a first one again, and may hold the browser for a while.
    this.hallFrames = 0;
    // Whatever waits for the card is given up, and done anew once it is back.
    this.chores.stop();
    this.garage.lose();
    this.lights.lose();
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
    this.rest();
    this.painter = painter;
    this.early = this.beginEarly();
    this.sizeIsNew = true;
    // Unless the visitor has chosen another level meanwhile.
    const below = this.level === away.level ? levelBelow(away.level) : null;
    if (below) {
      this.stepDown.startAt(below);
      this.takeLevel(below);
    }
    away.tell();
    if (away.sent && this.bays.hall) {
      this.returns = true;
    } else {
      // The hall is still on its way, behind the loading screen.
      this.events.emit('quality', { level: this.level, reason: 'lost' });
    }
    this.goOnLoading();
  }

  /** There is no picture any more: the graphics card does not come back, or drops everything also on the lowest level. */
  private stopForGood(level: Quality, cause?: unknown): void {
    this.gone = true;
    this.loop.stop();
    this.problems.report('context-gone', cause ? `${level}: ${cause}` : level);
  }

  /** The cars in the order of their way to the visitor. Each stands where it stands in the list. */
  private nearestFirst(cars: readonly BayCar[]): readonly BayCar[] {
    const { place } = this.camera;
    const at =
      place?.at === 'car' || place?.at === 'configure'
        ? cars.findIndex(({ slug }) => slug === place.slug)
        : place?.at === 'hall'
          ? place.position - 1
          : 0;
    const way = (car: BayCar) => Math.abs(cars.indexOf(car) - at);
    return [...cars].sort((one, other) => way(one) - way(other));
  }

  goTo(destination: Destination, how?: 'fly' | 'cut'): void {
    this.pace.setOff();
    this.camera.goTo(destination, how);
    this.followPlace();
  }

  skipOpening(): void {
    if (this.camera.skipOpening()) {
      this.followPlace();
    }
  }

  /** The visitor may wait for other files now. */
  private followPlace(): void {
    this.countFiles();
    this.goOnLoading();
    this.tellWaiting();
    this.loop.invalidate();
  }

  walkBy(step: 1 | -1): void {
    this.camera.step(step);
  }

  turnBy(right: number, up: number): void {
    this.camera.turn(right, up);
  }

  zoomBy(notches: number): void {
    this.camera.zoom(notches);
  }

  setMoveStyle(how: 'fly' | 'cut'): void {
    this.camera.setMoveStyle(how);
  }

  setCoveredArea(pixels: CoveredArea): void {
    this.camera.setCoveredArea(pixels);
  }

  applyEffects(slug: string, effects: readonly OptionEffect[]): void {
    this.garage.applyEffects(slug, effects);
  }

  setLightWalls(lit: boolean): void {
    this.lights.lightByHand(lit);
  }

  /** On "auto" the engine starts on the level of this device again, and drops to a lower one when it is too slow. */
  setQuality(level: Quality | 'auto'): void {
    this.choosesLevel = level === 'auto' && !this.meter;
    const next = level === 'auto' ? levelOf(this.touch) : level;
    this.stepDown.startAt(next);
    this.useLevel(next, level === 'auto' ? 'start' : 'visitor');
  }

  private useLevel(level: Quality, reason: EngineEvents['quality']['reason']): void {
    this.takeLevel(level);
    this.events.emit('quality', { level, reason });
  }

  private takeLevel(level: Quality): void {
    this.level = level;
    const { car } = this.kit;
    this.useKit(createStageKit(level, this.touch));
    if (this.kit.car !== car) {
      // The level wants other detailed cars. The old ones stay until the new ones have come.
      this.garage.giveUp();
    }
    this.garage.tryAgain();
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
    this.chores.stop();
    this.loop.stop();
    const { away } = this;
    this.away = null;
    away?.tell();
    this.stopWatching();
    this.stopWatchingCard();
    this.stopListening();
    this.hideState();
    this.events.clear();
    // The hall comes last: it would free what still stands in it, and only the shapes of that.
    this.garage.dispose();
    this.lights.dispose();
    this.bays.clear();
    this.sign?.mesh.removeFromParent();
    this.sign?.dispose();
    this.sign = null;
    this.noLight?.dispose();
    this.bays.hall?.dispose();
    this.bays.hall = null;
    this.camera.dispose();
    if (!away) {
      this.painter.dispose();
    }
  }

  /**
   * Fetches the file of the hall, and the light that Blender baked for it, which comes in pictures next to the file: that
   * of its lamps, and that of its light walls. The file names them. Where the page has named them before, all three come
   * together.
   */
  private async fetchHall(): Promise<HallFiles | null> {
    const file = this.files.model(HALL_FILE);
    const named = this.hallFiles.filter((name) => name !== HALL_FILE && name !== LIGHT_TO_COME);
    const early = new Map(named.map((picture) => [picture, this.files.picture(picture)]));
    const root = await file;
    if (!root) {
      return null;
    }
    const hall = new Hall(root, (name) => this.problems.lacks(name));
    const pictures = [hall.baked, hall.wallsLight].map((light) =>
      light ? folderOf(HALL_FILE) + light.picture : null,
    );
    if (named.length === 0) {
      this.hallFiles = [HALL_FILE, ...pictures.filter((picture) => picture !== null)];
      this.countFiles();
    }
    const [lamps, wallsLight] = await Promise.all(
      pictures.map((picture) =>
        picture && !this.disposed ? (early.get(picture) ?? this.files.picture(picture)) : null,
      ),
    );
    return { hall, lamps, wallsLight };
  }

  /** Puts up the hall in its light. The cars and their walls come into it as soon as they are there. */
  private async buildHall(files: HallFiles | null): Promise<void> {
    if (!files) {
      return;
    }
    const { hall, lamps, wallsLight } = files;
    if (lamps) {
      hall.useBakedLight(lamps);
    }
    if (wallsLight) {
      // Without the picture of light it frees this one again.
      hall.useWallsLight(wallsLight);
    }
    hall.useLampShadows(this.garage.lampShadows);
    // The pictures of light draw the hall for the first time, one part after another, and would wait for each shader.
    await this.compile(hall.root, HALL_FILE, ({ texture }) => hall.reflect(texture, null));
    while (this.away) {
      // The pictures of light are made on the graphics card.
      await this.away.over;
    }
    if (this.disposed) {
      // The visitor left the page while a file was on its way.
      hall.dispose();
      return;
    }
    // The hall lies on its own floor, whose light Blender baked with the rest: it mirrors nothing.
    this.lights.enter(hall);
    this.bays.hall = hall;
    this.scene.add(hall.root);
    this.useKit(this.kit);
    this.camera.useHall(hall);
    void this.raiseSign(hall);
    this.goOnLoading();
    this.loop.invalidate();
  }

  /** Puts up the sign over the gate. It waits for its typeface, and the hall does not wait for it. */
  private async raiseSign(hall: Hall): Promise<void> {
    const point = hall.anchor('Sign_Front');
    if (!point) {
      return;
    }
    const spec = signSpec(point);
    const pattern = await this.drawSign(SIGN_TEXT, spec).catch((cause: unknown) => {
      this.problems.flaw('the sign', cause);
      return null;
    });
    if (!pattern) {
      return;
    }
    const sign = new FrontSign(spec, pattern);
    if (this.readying) {
      // It comes after the hall, whose parts are already on their way to the graphics card.
      await this.getReady(sign.mesh, 'the sign');
    }
    if (this.disposed) {
      sign.dispose();
      return;
    }
    point.add(sign.mesh);
    this.sign = sign;
    this.loop.invalidate();
  }

  /** The detailed models follow the visitor, once there is a picture. */
  private followVisitor(): void {
    const { bays, camera, chores, lights } = this;
    const stop = this.ready ? camera.nearStop : null;
    // Through the gate nobody sees them, and the opening waits for every light model.
    const outside = camera.place?.at === 'entrance' || camera.isOpening;
    if (stop !== null && !(outside && !bays.stand(bays.cars))) {
      const rests = camera.stands && camera.arrived && !lights.busy;
      this.garage.follow(stop, rests && chores.waiting === 0);
    }
  }

  /**
   * Has the shaders of a model made beside the page, while other files are still on their way. If that fails, its first
   * picture waits for them.
   *
   * @param what Its name for the report.
   * @param lend Lets it mirror the picture without light, where it mirrors another one than the scene's own.
   */
  private async compile(
    model: Object3D,
    what: string,
    lend?: (noLight: Light) => void,
  ): Promise<void> {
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
  private async getReady(model: Object3D, what: string, signal?: AbortSignal): Promise<void> {
    // While the graphics card is away, there is nothing to do: what stands in the hall is sent with the rest.
    if (!this.disposed && !this.away) {
      const work = this.painter.getReady(model, this.scene, this.eye);
      await this.chores
        .add(work, 'always', signal)
        .catch((cause: unknown) => this.problems.flaw(`the first picture of ${what}`, cause));
    }
  }

  /** Applies what a quality level changes. The new number of pixels follows with the next picture. */
  private useKit(kit: StageKit): void {
    this.kit = kit;
    this.painter.setBloom(kit.bloom);
    if (this.bays.hall) {
      this.bays.hall.glow.visible = kit.paintedGlow;
    }
    this.sizeIsNew = true;
    this.loop.invalidate();
  }

  /** What the picker can meet under the pointer. */
  private sights(): Sights {
    const { bays, camera, eye } = this;
    return {
      camera: eye,
      canvasSize: camera.framing.canvasSize,
      rig: camera.rig,
      atCar: camera.carHere,
      held: camera.holding,
      gate: bays.hall?.gate.box ?? null,
      cars: bays.cars.map(({ slug, anchor }) => {
        const { box, wall } = bays.named(anchor);
        return { slug, box, wall: wall?.wall.mesh ?? null };
      }),
    };
  }

  /** A part of the engine is busy now: frames follow one another until none is any more. */
  private run(): void {
    this.endRunning ??= this.loop.keepRunning();
  }

  /**
   * Lets the frames end once no part is busy. Asked at the end of a frame, and not of each part as it moves on: what a
   * later one does can make an earlier one busy again, as a landing lights the walls.
   */
  private rest(): void {
    const { away, camera, lights, meter, trying } = this;
    if (!away && !camera.busy && !lights.busy && !meter && !trying) {
      this.endRunning?.();
      this.endRunning = null;
    }
  }

  /**
   * One frame: what waits is done a piece at a time, then everything moves on, and then the picture is drawn, unless
   * nothing in it has changed.
   */
  private frame(elapsedMs: number, draws: boolean): void {
    if (this.away) {
      this.away.waitedMs += elapsedMs;
      if (this.away.waitedMs >= CARD_BACK_WITHIN_MS) {
        this.stopForGood(this.away.level, this.away.cause);
      }
      return;
    }
    if (this.choosesLevel && elapsedMs > 0) {
      const level = this.stepDown.add(elapsedMs, this.steady);
      if (level) {
        this.useLevel(level, 'slow');
      }
    }
    this.steady = false;
    const movesMs = this.pace.stepOf(elapsedMs);
    const works = this.chores.waiting > 0;
    // First, so that work for a camera that stands begins after the picture where it came to rest. Behind the loading
    // screen nobody sees the camera move, and the work for the first picture waits for nothing.
    this.chores.go(this.ready ? PIECES.shown : PIECES.loading, !this.ready || this.camera.stands);
    // Behind the loading screen nothing is drawn: a picture would hold the browser until the graphics card has
    // everything. And nothing fades that nobody sees.
    const hidden = this.bays.hall !== null && !this.ready;
    if (!hidden) {
      this.lights.advance(movesMs, this.camera.flies, this.kit.relightEveryMs);
    }
    this.camera.advance(movesMs);
    this.followVisitor();
    if (!draws || hidden) {
      return;
    }
    this.draw();
    this.tellWaiting();
    this.steady = !works && this.isQuiet();
    this.tryLevel();
    // The first picture may take long: the visitor arrives when it is there.
    this.camera.arriveWhenLoaded();
    // The camera may have come to a place where the mouse can do something else, or have moved a car under it.
    this.picker.showHand();
    const second = this.meter?.add(elapsedMs);
    if (second) {
      const { width, height } = this.canvas;
      this.events.emit('measured', {
        ...second,
        ...this.painter.cost(),
        pixels: { width, height },
      });
    }
    // The time is that of the frame before, and so is what was on its way. The first frame has none before it.
    if (this.meter && elapsedMs > 0) {
      this.events.emit('frame', { ms: elapsedMs, loading: this.loadingFor > 0 });
    }
    this.loadingFor = this.garage.coming > 0 ? 2 : Math.max(0, this.loadingFor - 1);
  }

  /**
   * On the street nothing moves while the visitor reads, so no frame says whether the level suits this device. Without
   * this the rule would learn it in the middle of the opening. So the street is drawn again and again, once nothing else
   * is left to do, until the rule knows: for two seconds on a device that is quick enough.
   */
  private tryLevel(): void {
    const tries =
      this.choosesLevel &&
      !this.stepDown.settled &&
      this.camera.rig === 'entrance' &&
      this.camera.arrived &&
      this.isQuiet();
    this.trying = tries;
    if (tries) {
      this.run();
    }
  }

  /** Whether nothing is on its way, and nothing waits: then a frame takes only what its picture costs. */
  private isQuiet(): boolean {
    const { bays, chores, garage } = this;
    return chores.waiting === 0 && garage.coming === 0 && bays.stand(bays.cars);
  }

  private draw(): void {
    const { canvasSize } = this.camera.framing;
    if (!canvasSize) {
      return;
    }
    if (this.sizeIsNew) {
      // Only now, and not when the size was reported: a new size empties the canvas, and the browser would
      // show that empty picture for one frame.
      this.sizeIsNew = false;
      const { width, height } = canvasSize;
      const pixelRatio = pixelRatioFor(width, height, this.deviceRatio(), this.level);
      this.painter.resize({ width, height, pixelRatio });
      // At a car the lens fits the new size.
      this.camera.reshow();
    }
    this.camera.useLens();
    this.painter.setExposure(this.exposure() * this.camera.brightness);
    this.painter.paint(this.scene, this.eye);
    this.frames++;
    if (this.bays.hall) {
      this.hallFrames++;
      this.mark('shown');
    }
  }

  /** How far the camera opens up where it stands. */
  private exposure(): number {
    const ofTheHall = this.bays.hall?.exposureFor(this.eye.position) ?? 1;
    return ofTheHall * this.lights.exposure;
  }

  /** Marks a moment of the loading for whoever measures it, only the first time that it comes. */
  private mark(moment: keyof typeof MARKS): void {
    if (!this.marked.has(moment)) {
      this.marked.add(moment);
      performance.mark(MARKS[moment]);
    }
  }

  private state(): ShowroomState {
    const { camera, eye } = this;
    const { hall } = this.bays;
    const { canvasSize, coveredNow, screen } = camera.framing;
    const picture = camera.standsAt && canvasSize ? { camera: eye, screen } : null;
    return {
      place: camera.place,
      arrived: camera.arrived,
      hallPosition: camera.hallPosition,
      rig: camera.rig,
      eye: camera.standsAt?.toArray().map((value) => rounded(value, 3)) ?? null,
      gate: hall ? rounded(hall.gate.open, 2) : null,
      lens: rounded(camera.lensDeg, 1),
      exposure: rounded(this.exposure(), 3),
      covered: coveredNow,
      quality: this.level,
      frames: this.frames,
      memory: this.painter.memory(),
      models: [
        ...(hall ? [HALL_FILE] : []),
        ...this.bays.parked.flatMap(({ shown }) => shown?.files ?? []),
      ].sort(),
      waiting: this.garage.coming + this.chores.waiting,
      colors: Object.fromEntries(
        this.bays.cars.flatMap((car) => {
          const { shown } = this.bays.named(car.anchor);
          return shown ? [[car.slug, colorsOf(shown, this.bays.effectsOf(car))]] : [];
        }),
      ),
      // By their bay: the walls go up in the order in which their names are drawn.
      walls: this.bays.walls
        .map((standing) => wallOf(standing, picture))
        .sort((one, other) => one.bay.localeCompare(other.bay)),
      problems: this.problems.list,
    };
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
