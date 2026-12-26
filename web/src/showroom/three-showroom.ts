import { Color, PerspectiveCamera, Scene, Texture } from 'three';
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
import { exposeState, stateOf } from './probe';
import { CardKeeper, CardParts } from './render/card-keeper';
import { Chores, Work } from './render/chores';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { FrameMeter } from './render/frame-meter';
import { Pace } from './render/pace';
import { StageKit } from './render/stage-kit';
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

/** The background of the page (docs/page.md). */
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
 * the loading screen and in the dark of a cut that waits for cars, where nothing moves.
 */
const PIECES = { shown: 1, loading: 8 };

/** What the engine takes from the browser. Tests hand in their own parts. */
export interface ShowroomParts extends CardParts {
  clock: FrameClock;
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

/** The light that Blender baked for the hall: that of its lamps, and that of its light walls. Empty where it did not come. */
interface HallLight {
  light: Texture | null;
  wallsLight: Texture | null;
}

/**
 * The engine that draws the hall with Three.js. Angular sees only the methods of ShowroomEngine.
 *
 * It builds its parts and holds the order of things: while the hall and the cars come, in each frame, and when the
 * graphics card has dropped everything. The parts do the work.
 */
export class ThreeShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private readonly problems = new Problems(
    (problem) => this.events.emit('problem', problem),
    (file) => this.events.emit('solved', { file }),
  );
  private readonly scene = new Scene();
  /** The camera as Three.js draws with it. The eye is 1.9 m above the floor (docs/models.md). */
  private readonly eye = new PerspectiveCamera(HALL_LENS, 1, 0.1, 200);
  private readonly canvas: HTMLCanvasElement;
  private readonly loop: FrameLoop;
  /**
   * What the graphics card or the processor needs longer for than a fast screen shows a picture: it comes in pieces,
   * a few in each frame.
   */
  private readonly chores: Chores;
  private readonly pace = new Pace();
  /** Draws, on the level that suits the device, and waits for the graphics card when that has gone. */
  private readonly card: CardKeeper;
  /** What stands in the hall: its bays, with their cars, their light walls and their accent lights. */
  private readonly bays = new Bays();
  /** Lights them. */
  private readonly lights: LightDirector;
  /** Moves the visitor through them. */
  private readonly camera: CameraDirector;
  /** Parks the cars in them. */
  private readonly garage: Garage;
  private readonly picker: Picker;
  private readonly files: ModelFiles;
  /** How much has come of the files that the visitor waits for. */
  private readonly downloads = new Downloads((progress) => this.events.emit('progress', progress));
  private readonly drawSign: DrawSign;
  /** Sums up the frames of each second. Only when the engine measures, for the ?perf panel. */
  private readonly meter: FrameMeter | null;
  /**
   * So many frames still belong to a detailed model that is on its way: those until it has come, and the one that draws
   * it for the first time.
   */
  private loadingFor = 0;
  /** The download of the hall that is under way. */
  private fetching: Promise<void> | null = null;
  /** That of the hall's light, when it is fetched once more. */
  private fetchingLight: Promise<void> | null = null;
  /** The files of the hall, as far as somebody has named them: the page, or else the hall's own file. */
  private hallFiles: readonly string[] = [HALL_FILE, LIGHT_TO_COME];
  /** Comes with the last of them. The cars that the first picture does not show wait for it. */
  private hallCame: Promise<unknown> = Promise.resolve();
  /** The sign over the gate. Empty until its typeface has come. */
  private sign: FrontSign | null = null;
  /** The way there, once the hall has come with the cars that its first picture shows, and whether it is done. */
  private readying: Promise<void> | null = null;
  private sent = false;
  /** Whether the first picture can be drawn: the hall is on the graphics card, with the cars that stand in it. */
  private ready = false;
  /** Whether all that was there, or on its way, when the card dropped everything. */
  private hadAll = false;
  /** Whether the page has to learn that there is a picture again, once everything is back on the card. */
  private returns = false;
  /** Whether the visitor waits for a picture, as the page knows it. */
  private waited = true;
  /** Whether the page has heard since the last arrival that the picture is complete. */
  private completed = false;
  private levelAnnounced = false;
  /** The moments of the loading that have come. */
  private readonly marked = new Set<keyof typeof MARKS>();
  /** The pictures drawn so far, and those of them that showed the hall. Before it comes, the scene is empty. */
  private frames = 0;
  private hallFrames = 0;
  /** Ends the frames that follow one another. Empty while no part of the engine is busy. */
  private endRunning: (() => void) | null = null;
  private readonly stopWatching: () => void;
  private readonly stopListening: () => void;
  private readonly hideState: () => void;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, parts: Partial<ShowroomParts> = {}) {
    this.canvas = canvas;
    this.picker = new Picker(
      canvas,
      () => this.sights(),
      (goal) => this.events.emit('clicked', goal),
      (goal) => this.events.emit('pointed', goal),
    );
    this.files = new ModelFiles(
      parts.loadModel ?? loadGlb,
      parts.loadPicture ?? readPicture,
      this.downloads,
      this.problems,
    );
    this.drawSign = parts.drawSign ?? drawFrontSign;
    this.meter = parts.measure ? new FrameMeter() : null;
    this.loop = new FrameLoop((elapsedMs, draws) => {
      this.frame(elapsedMs, draws);
      this.rest();
    }, parts.clock ?? browserClock);
    this.chores = new Chores(() => this.loop.wake());
    const { bays, scene, eye, chores, loop, problems } = this;
    try {
      this.card = new CardKeeper(canvas, parts, scene, eye, chores, loop, problems, {
        screen: () => this.camera.framing.screen,
        followLevel: (before) => this.followLevel(before),
        lost: () => this.loseEverything(),
        back: () => this.sendAgain(),
        run: () => this.run(),
      });
    } catch (cause) {
      // There is no WebGL 2, and so no engine. The loop would go on listening to the page.
      loop.stop();
      throw cause;
    }
    const drawWall = parts.drawWall ?? drawWallPattern;
    this.lights = new LightDirector(bays, scene, drawWall, this.card, chores, loop, problems, {
      camera: () => this.camera,
      run: () => this.run(),
    });
    this.camera = new CameraDirector(eye, bays, this.lights, this.events, loop, {
      isReady: () => this.ready,
      pictures: () => this.hallFrames,
      arrived: () => (this.completed = false),
      run: () => this.run(),
    });
    this.garage = new Garage(bays, this.files, this.lights, this.card, chores, loop, problems, {
      isSending: () => this.readying !== null,
      hall: () => this.fetching,
      reshow: () => this.camera.reshow(),
      goOnLoading: () => this.goOnLoading(),
    });
    // The shaders for a car's shadows and for a light wall, while the files are on their way.
    this.card.begin([this.garage.lampShadows.sample, this.lights.sampleWall.mesh]);
    if (this.meter) {
      // A hall at rest shows nothing to measure. So it is drawn frame after frame, as long as the engine lives.
      this.run();
    }

    this.scene.background = new Color(NIGHT);
    this.eye.position.set(0, 1.9, 0);

    this.stopWatching = (parts.watchSize ?? watchSize)(canvas, (width, height) => {
      this.camera.framing.canvasSize = width > 0 && height > 0 ? { width, height } : null;
      this.card.newSize();
    });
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
    const { camera, card, garage } = this;
    const probed = { bays, camera, eye, card, garage, chores, problems };
    this.hideState = exposeState(() =>
      stateOf(probed, HALL_FILE, { exposure: this.exposure(), frames: this.frames }),
    );
  }

  /** It never fails: what could not be loaded is reported as a "problem", and the next call tries again. */
  async load(cars: readonly BayCar[], sizes: FileSizes = {}): Promise<void> {
    const underWay = this.fetching;
    this.bays.cars = cars;
    this.garage.tryAgain();
    this.downloads.know(sizes);
    // The detailed models follow the visitor in every frame, and a hall that stands still has none.
    this.loop.wake();
    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.tellLevel('start');
    }
    if (!this.bays.hall && !underWay) {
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
        .then((came) => (came ? this.buildHall(came.hall, came.light) : undefined))
        .finally(() => (this.fetching = null));
    } else {
      this.fetchingLight ??= this.fetchLightAgain(underWay).finally(
        () => (this.fetchingLight = null),
      );
    }
    // Together with the hall come the cars that its first picture shows, and then the others, so that they take no
    // part of the line from it: first those next to the visitor. These are the light models. The detailed ones follow
    // the visitor.
    const shows = this.camera.carsHere;
    const parking = this.nearestFirst(shows).map((car) => this.garage.park(car));
    const first = Promise.all([this.hallCame, ...parking.map(({ came }) => came)]);
    const others = this.nearestFirst(cars).filter((car) => !shows.includes(car));
    parking.push(...others.map((car) => this.garage.park(car, first)));
    await Promise.all([this.fetching, this.fetchingLight, ...parking.map(({ shown }) => shown)]);
    await this.readying;
    await Promise.all(parking.map(({ done }) => done));
  }

  /**
   * Fetches the file of the hall, and the light that Blender baked for it, which comes in pictures next to the file: that
   * of its lamps, and that of its light walls. The file names them. Where the page has named them before, all three come
   * together.
   */
  private async fetchHall(): Promise<{ hall: Hall; light: HallLight } | null> {
    const file = this.files.model(HALL_FILE);
    const named = this.hallFiles.filter((name) => name !== HALL_FILE && name !== LIGHT_TO_COME);
    const early = new Map(named.map((picture) => [picture, this.files.picture(picture)]));
    const root = await file;
    if (!root) {
      return null;
    }
    const hall = new Hall(root, (name) => this.problems.lacks(name));
    if (named.length === 0) {
      this.hallFiles = [HALL_FILE, ...picturesFor(hall).filter((picture) => picture !== null)];
      this.countFiles();
    }
    return { hall, light: await this.fetchLight(hall, early) };
  }

  /** @param early The pictures that are on their way already, by their files. */
  private async fetchLight(
    hall: Hall,
    early?: ReadonlyMap<string, Promise<Texture | null>>,
  ): Promise<HallLight> {
    const [light, wallsLight] = await Promise.all(
      picturesFor(hall).map((picture) =>
        picture && !this.disposed ? (early?.get(picture) ?? this.files.picture(picture)) : null,
      ),
    );
    return { light, wallsLight };
  }

  /**
   * The hall stands without a part of its light when one of its pictures did not come. They are asked for once more.
   *
   * @param underWay The hall, when that is still on its way, perhaps without its light.
   */
  private async fetchLightAgain(underWay: Promise<void> | null): Promise<void> {
    await underWay;
    const { hall } = this.bays;
    if (!hall || picturesFor(hall).every((picture) => picture === null)) {
      return;
    }
    const came = await this.fetchLight(hall);
    if (this.disposed) {
      came.light?.dispose();
      came.wallsLight?.dispose();
    } else if (came.light || came.wallsLight) {
      this.lightHall(hall, came);
      this.lights.relightHall();
      this.loop.invalidate();
    }
  }

  private lightHall(hall: Hall, { light, wallsLight }: HallLight): void {
    if (light) {
      hall.useBakedLight(light);
    }
    if (wallsLight) {
      // Without the picture of light it frees this one again.
      hall.useWallsLight(wallsLight);
    }
    // Last, because a shadow takes away from all the light that lies on the floor.
    hall.useLampShadows(this.garage.lampShadows);
  }

  /** Puts up the hall in its light. The cars and their walls come into it as soon as they are there. */
  private async buildHall(hall: Hall, light: HallLight): Promise<void> {
    this.lightHall(hall, light);
    // The pictures of light draw the hall for the first time, one part after another, and would wait for each shader.
    await this.card.compile(hall.root, HALL_FILE, ({ texture }) => hall.reflect(texture, null));
    while (this.card.isAway) {
      // The pictures of light are made on the graphics card.
      await this.card.whenBack;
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
    hall.glow.visible = this.card.kit.paintedGlow;
    this.card.applyLevel();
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
      await this.card.getReady(sign.mesh, 'the sign');
    }
    if (this.disposed) {
      sign.dispose();
      return;
    }
    point.add(sign.mesh);
    this.sign = sign;
    this.loop.invalidate();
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

  /**
   * Goes on with the first picture whenever something has come, or the visitor asks for another place. Once the cars
   * are there that it shows, everything goes to the graphics card, and then it can be drawn.
   */
  private goOnLoading(): void {
    if (!this.bays.hall || this.ready || this.card.isAway || this.disposed) {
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
        this.tellLevel('lost');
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

  /** The hall and the cars, and the pictures that only the graphics card had, when it has dropped them. */
  private *everything(): Work {
    // The light models too that wait behind the detailed ones: they are shown when the visitor walks on.
    this.garage.showLightModels(true);
    try {
      yield* this.card.painter.getReady(this.scene, this.scene, this.eye);
    } catch (cause) {
      // It is shown all the same, and its first picture waits.
      this.problems.flaw('the first picture', cause);
    } finally {
      this.garage.showLightModels(false);
    }
    yield* this.garage.settleAll();
    yield* this.lights.renewLost();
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

  /** Marks a moment of the loading for whoever measures it, only the first time that it comes. */
  private mark(moment: keyof typeof MARKS): void {
    if (!this.marked.has(moment)) {
      this.marked.add(moment);
      performance.mark(MARKS[moment]);
    }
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

  setQuality(level: Quality | 'auto'): void {
    this.card.setQuality(level);
    this.tellLevel(level === 'auto' ? 'start' : 'visitor');
  }

  private tellLevel(reason: EngineEvents['quality']['reason']): void {
    this.events.emit('quality', { level: this.card.level, reason });
  }

  /** The hall and the garage follow the level of the picture. */
  private followLevel(before: StageKit): void {
    const { kit } = this.card;
    if (this.bays.hall) {
      this.bays.hall.glow.visible = kit.paintedGlow;
    }
    if (kit.car !== before.car) {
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

  /** The graphics card has dropped everything that it held for the page. Whatever waits for it is given up. */
  private loseEverything(): void {
    this.hadAll = this.readying !== null;
    this.ready = false;
    this.readying = null;
    this.sent = false;
    // The next picture is a first one again, and may hold the browser for a while.
    this.hallFrames = 0;
    this.chores.stop();
    this.camera.lose();
    this.garage.lose();
    this.lights.lose();
  }

  /** The graphics card is back, empty: everything is done anew. */
  private sendAgain(): void {
    this.rest();
    if (this.hadAll && this.bays.hall) {
      this.returns = true;
    } else {
      // The hall is still on its way, behind the loading screen.
      this.tellLevel('lost');
    }
    this.goOnLoading();
  }

  /**
   * One frame: what waits is done a piece at a time, then everything moves on, and then the picture is drawn, unless
   * nothing in it has changed.
   */
  private frame(elapsedMs: number, draws: boolean): void {
    if (this.card.isAway) {
      this.card.wait(elapsedMs);
      return;
    }
    if (this.card.judge(elapsedMs)) {
      this.tellLevel('slow');
    }
    const movesMs = this.pace.stepOf(elapsedMs);
    const works = this.chores.waiting > 0;
    const wasDark = this.camera.waitsInTheDark;
    // First, so that work for a camera that stands begins after the picture where it came to rest. Behind the loading
    // screen nobody sees the camera move, and the work for the first picture waits for nothing.
    this.chores.go(
      this.ready && !wasDark ? PIECES.shown : PIECES.loading,
      !this.ready || this.camera.stands,
    );
    // Behind the loading screen nothing is drawn: a picture would hold the browser until the graphics card has
    // everything. And nothing fades that nobody sees.
    const hidden = this.bays.hall !== null && !this.ready;
    if (!hidden) {
      this.lights.advance(movesMs, this.camera.flies, this.card.kit.relightEveryMs);
    }
    this.camera.advance(movesMs);
    this.followVisitor();
    this.tellComplete();
    // The dark picture of a cut stays until the cars have come. To draw it again would only make them come later: without
    // a graphics card a picture takes a good part of a second.
    const staysDark = wasDark && this.camera.waitsInTheDark;
    if (!draws || hidden || staysDark) {
      return;
    }
    const drew = this.draw();
    this.tellWaiting();
    // A frame without a picture says nothing about the level.
    const quiet = drew && this.isQuiet();
    const onTheStreet = this.camera.rig === 'entrance' && this.camera.arrived;
    this.card.watch(!works && quiet, onTheStreet && quiet);
    // The first picture may take long: the visitor arrives when it is there.
    this.camera.arriveWhenLoaded();
    // The camera may have come to a place where the mouse can do something else, or have moved a car under it.
    this.picker.showHand();
    const second = this.meter?.add(elapsedMs);
    if (second) {
      const { width, height } = this.canvas;
      this.events.emit('measured', {
        ...second,
        ...this.card.painter.cost(),
        pixels: { width, height },
      });
    }
    // The time is that of the frame before, and so is what was on its way. The first frame has none before it.
    if (this.meter && elapsedMs > 0) {
      this.events.emit('frame', { ms: elapsedMs, loading: this.loadingFor > 0 });
    }
    this.loadingFor = this.garage.coming > 0 ? 2 : Math.max(0, this.loadingFor - 1);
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

  /** Tells the page once after each arrival that the picture looks as it will stay. */
  private tellComplete(): void {
    const { arrived, nearStop, place } = this.camera;
    if (this.completed || !arrived || !this.bays.hall || !place || this.lights.busy) {
      return;
    }
    // Through the gate nobody sees a detail.
    if (place.at !== 'entrance' && nearStop !== null && !this.garage.isDetailed(nearStop)) {
      return;
    }
    this.completed = true;
    this.events.emit('complete', place);
  }

  /** @returns Whether it drew: a hidden canvas has no size, and gets no picture. */
  private draw(): boolean {
    const { canvasSize } = this.camera.framing;
    if (!canvasSize) {
      return false;
    }
    if (this.card.resize(canvasSize)) {
      // At a car the lens fits the new size.
      this.camera.reshow();
    }
    this.camera.useLens();
    this.card.paint(this.exposure() * this.camera.brightness);
    this.frames++;
    if (this.bays.hall) {
      this.hallFrames++;
      this.mark('shown');
    }
    return true;
  }

  /** How far the camera opens up where it stands. */
  private exposure(): number {
    const ofTheHall = this.bays.hall?.exposureFor(this.eye.position) ?? 1;
    return ofTheHall * this.lights.exposure;
  }

  /** Whether nothing is on its way, and nothing waits: then a frame takes only what its picture costs. */
  private isQuiet(): boolean {
    const { bays, chores, garage } = this;
    return chores.waiting === 0 && garage.coming === 0 && bays.stand(bays.cars);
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
    const { camera, card, lights, meter } = this;
    if (!camera.busy && !card.busy && !lights.busy && !meter) {
      this.endRunning?.();
      this.endRunning = null;
    }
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
      passes: camera.passes,
      gate: bays.hall?.gate.box ?? null,
      cars: bays.cars.map(({ slug, anchor }) => {
        const { box, wall } = bays.named(anchor);
        return { slug, box, wall: wall?.wall.mesh ?? null };
      }),
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.chores.stop();
    this.loop.stop();
    this.stopWatching();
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
    this.bays.hall?.dispose();
    this.bays.hall = null;
    this.camera.dispose();
    this.card.dispose();
  }
}

/** The files of the pictures of light that the hall still lacks (Hall.lacks). */
function picturesFor(hall: Hall): (string | null)[] {
  const { light, wallsLight } = hall.lacks;
  return [light, wallsLight].map((picture) => picture && folderOf(HALL_FILE) + picture);
}
