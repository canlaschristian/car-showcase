import { Color, Mesh, Object3D, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { carPlace, CarPose, carPose } from './camera/car-view';
import { listenToVisitor } from './camera/hall-input';
import { HallPath } from './camera/hall-path';
import { HallWalk } from './camera/hall-walk';
import { usePaint } from './cars/paint';
import { PartIndex } from './cars/part-index';
import {
  BayCar,
  CarView,
  Destination,
  EngineEvents,
  OptionEffect,
  Quality,
  ShowroomEngine,
} from './contract';
import { atOnce, Glides, Motion } from './effects/glides';
import { handlerFor, Targets } from './effects/handlers';
import { Emitter } from './events';
import { exposeState, ShowroomState } from './probe';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { FrameMeter } from './render/frame-meter';
import { Light, Painter, webglPainter } from './render/painter';
import { createStageKit, StageKit } from './render/stage-kit';
import { watchSize } from './render/watch-size';
import { AccentLight } from './stage/accent-light';
import { ContactShadows } from './stage/contact-shadow';
import { LampShadows } from './stage/lamp-shadows';
import { freeModel } from './stage/free-model';
import { Hall } from './stage/hall';
import { LightWall, wallSpec } from './stage/light-wall';
import { LightBank } from './stage/lights';
import { loadGlb, LoadModel, LoadPicture, readPicture } from './stage/load-model';
import { DrawWall, drawWallPattern } from './stage/wall-pattern';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';
const HALL_FILE = 'hall/v3/hall.glb';
/**
 * Stands for the hall's picture of light on the loading screen, until the file of the hall names it. A slash
 * cannot begin the name of a file.
 */
const LIGHT_TO_COME = '/light of the hall';

/**
 * How strongly the picture of the lit hall lights the cars and the steel: as bright as the light that Blender
 * worked out. With 2, a car would outshine the wall behind it.
 */
const LIGHT_STRENGTH = 1;

/** The lens in the hall, in degrees (section 3.3 of PLAN.md). Every view of a car brings its own. */
const HALL_LENS = 38;

/** What the engine takes from the browser. Tests hand in their own parts. */
export interface ShowroomParts {
  /** The level to start on. */
  quality: Quality;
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
}

/** The hall with everything that exists only once it is loaded. */
interface Stage {
  hall: Hall;
  path: HallPath;
  walk: HallWalk;
  /** The picture of the hall from Probe_Hall, which its steel, shades and glass mirror, and the cars until a bay has one. */
  hallLight: Picture;
  /**
   * The picture of the street from Probe_Outside, which the steel, shades and glass mirror where they face the
   * street. It is made once: the light walls, deep in the hall, hardly reach it. Null when the file has no point for it.
   */
  streetLight: Light | null;
  /** The picture of the bay of the car that was put there last, which the cars mirror, and where it was made. */
  bayLight: (Picture & { anchor: string; from: Vector3 }) | null;
}

/** A picture of light, and what the light walls showed when it was made: it is made again when they change. */
interface Picture {
  light: Light;
  walls: string;
}

/** The point of the light wall behind a car: Wall_Bay_01 belongs to the bay Bay_01 (section 3.3 of PLAN.md). */
const wallPointOf = (bay: string) => bay.replace('Bay_', 'Wall_Bay_');

/**
 * Where the picture of a bay is made: this high above the floor of the bay, about 1 m above the middle of a car,
 * in metres.
 */
const ABOVE_THE_BAY_M = 1.6;

/** A model that has come, and its file below /models/, for example "stand-in/v1/hero.glb". */
interface Model {
  file: string;
  root: Object3D;
}

/** A model of a car, dressed in the paint of the app, with its parts by name. */
interface CarModel extends Model {
  /** The light model shows the car from afar, the detailed one close up (section 2.4 of PLAN.md). */
  detailed: boolean;
  parts: PartIndex;
  /** The names that the options of its car looked for in vain. Each is reported once. */
  missing: Set<string>;
}

/** What stands in a bay: the light model of its car, and the detailed one, which takes its place once it came. */
interface BayModels {
  far: CarModel | null;
  detailed: CarModel | null;
}

/** The file of the light model in the folder of a car. */
const farOf = (folder: string) => `${folder}/far.glb`;

/**
 * What an option may change that is not in the file of a car, because the engine makes it (section 2.6 of
 * PLAN.md): the light wall behind the car, the accent light around it, and the rims on its four wheels.
 */
const MADE_BY_THE_ENGINE = new Set(['Light_Wall', 'Accent_Glow', 'Wheel_Slots']);

/** The engine that draws the hall with Three.js. Angular sees only the eight methods of ShowroomEngine. */
export class ThreeShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private readonly scene = new Scene();
  /** The eye is 1.9 m above the floor (section 3.3 of PLAN.md). */
  private readonly camera = new PerspectiveCamera(HALL_LENS, 1, 0.1, 200);
  private readonly painter: Painter;
  private readonly loop: FrameLoop;
  private readonly deviceRatio: () => number;
  private readonly loadModel: LoadModel;
  private readonly loadPicture: LoadPicture;
  private readonly drawWall: DrawWall;
  private readonly stopWatching: () => void;
  private readonly stopListening: () => void;
  private readonly hideState: () => void;
  /** Sums up the frames of each second. Only when the engine measures, for the ?perf panel. */
  private readonly meter: FrameMeter | null;

  private level: Quality;
  /** What the level changes: bloom, the glow of the lamps, the detailed car. */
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
  /** The cars that the page asked for last. A new level fetches their detailed copies again. */
  private cars: readonly BayCar[] = [];
  /** The models that stand in each bay, by the name of the bay. The detailed one is hero or lite, as the level says. */
  private readonly parked = new Map<string, BayModels>();
  /** What the page chose for each car last, by its slug. Until then, a car shows what came with it. */
  private readonly chosen = new Map<string, readonly OptionEffect[]>();
  /** Colours on their way to what the visitor chose. */
  private readonly glides = new Glides();
  /** The light wall behind each car, by the name of its bay, and the name of the car that it shows. */
  private readonly walls = new Map<string, { wall: LightWall; text: string }>();
  /** The accent light on the floor around each car, by the name of its bay. */
  private readonly accents = new Map<string, AccentLight>();
  /**
   * Whether the light walls glow. In the hall they all do (section 2.4 of PLAN.md). Until milestone 6 fades them
   * by the visitor's place, only the ?perf panel fades them down.
   */
  private wallsLit = true;
  /** Ends the frames that follow one another while a colour glides or a wall fades. Empty while nothing does. */
  private endChanging: (() => void) | null = null;
  /** The time since the pictures of light were last made again while a light wall changed. */
  private sinceRelit = 0;
  /** The soft dark patch under each car. */
  private readonly shadows = new ContactShadows();
  /** The shadows of the car that came last, under its bay's spotlights and pendant. */
  private readonly lampShadows = new LampShadows();
  /** The last work for each bay. The next waits for it, so that no file is fetched twice. */
  private readonly parking = new Map<string, Promise<void>>();
  /** How much of each file has come, for the loading screen. */
  private readonly downloads = new Map<string, { loaded: number; total: number }>();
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
    this.loadPicture = parts.loadPicture ?? readPicture;
    this.drawWall = parts.drawWall ?? drawWallPattern;
    this.painter = (parts.painter ?? webglPainter)(canvas);
    this.painter.setBloom(this.kit.bloom);
    this.loop = new FrameLoop((elapsedMs) => this.frame(elapsedMs), parts.clock ?? browserClock);
    this.meter = parts.measure ? new FrameMeter() : null;
    if (this.meter) {
      this.painter.startTiming();
      // A hall at rest shows nothing to measure. So it is drawn frame after frame, as long as the engine lives.
      this.loop.keepRunning();
    }

    this.scene.background = new Color(NIGHT);
    this.camera.position.set(0, 1.9, 0);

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
    this.cars = cars;
    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.events.emit('quality', { level: this.level, reason: 'start' });
    }
    if (!this.stage) {
      this.fetching ??= this.fetchHall().finally(() => (this.fetching = null));
    }
    // The cars come together with the hall, so that the loading screen soon knows how much is to come. The
    // visitor arrives as soon as every car shows its light model, and the detailed ones follow.
    const parking = cars.map((car) => this.park(car));
    await Promise.all([this.fetching, ...parking.map(({ shown }) => shown)]);
    this.arriveWhenLoaded();
    await Promise.all(parking.map(({ done }) => done));
  }

  /** Cuts to the place. The flight between two places, and fitting the car to the screen, follow in milestone 6. */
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
      this.events.emit('hallPosition', this.hallPosition);
    }
    this.aimCamera();
    this.loop.invalidate();
    this.arriveWhenLoaded();
  }

  skipOpening(): void {
    // The opening follows in milestone 9.
  }

  /** The colours glide there, on the car and on its light wall. A car that is not in the hall yet shows them when it comes. */
  applyEffects(slug: string, effects: readonly OptionEffect[]): void {
    this.chosen.set(slug, effects);
    for (const car of this.cars.filter((asked) => asked.slug === slug)) {
      const { far, detailed } = this.parked.get(car.anchor) ?? { far: null, detailed: null };
      for (const model of [far, detailed]) {
        if (model) {
          this.dress(model, effects, this.glides);
        }
      }
      const standing = this.walls.get(car.anchor);
      if (standing) {
        this.dressWall(standing.wall, effects, this.glides);
      }
      const accent = this.accents.get(car.anchor);
      if (accent) {
        this.dressAccent(accent, effects, this.glides);
      }
    }
    this.keepChanging();
  }

  setCoveredArea(): void {
    // The panel follows in milestone 7.
  }

  /** Fades every light wall up or down, and the walls that come later follow. */
  setLightWalls(lit: boolean): void {
    this.wallsLit = lit;
    for (const { wall } of this.walls.values()) {
      wall.fade(lit ? 'up' : 'down');
    }
    this.keepChanging();
  }

  /** Until milestone 10 the engine does not choose a level by itself, so "auto" means High. */
  setQuality(level: Quality | 'auto'): void {
    this.level = level === 'auto' ? 'high' : level;
    this.useKit(createStageKit(this.level));
    // The level may want other detailed cars. The old ones stay until the new ones have come.
    for (const car of this.cars) {
      void this.park(car).done;
    }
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
    // The cars first, while they still stand in the hall: the hall would free only their shapes.
    for (const { far, detailed } of this.parked.values()) {
      for (const model of [far, detailed]) {
        model?.root.removeFromParent();
        if (model) freeModel(model.root);
      }
    }
    this.parked.clear();
    // The light walls too: they stand on points of the hall, which would free their shapes but not their pictures.
    for (const { wall } of this.walls.values()) {
      wall.mesh.removeFromParent();
      wall.dispose();
    }
    this.walls.clear();
    // The accent lights too, which lie in the bays of the hall.
    for (const accent of this.accents.values()) {
      accent.mesh.removeFromParent();
      accent.dispose();
    }
    this.accents.clear();
    // The shadows too: they all share one shape, which the hall would free once for each of them.
    this.shadows.dispose();
    this.lampShadows.dispose();
    this.stage?.hallLight.light.dispose();
    this.stage?.streetLight?.dispose();
    this.stage?.bayLight?.light.dispose();
    this.stage?.hall.dispose();
    this.stage = null;
    this.painter.dispose();
  }

  private async fetchHall(): Promise<void> {
    // The pictures of light come after the file and count from now on, so that the total does not grow.
    this.downloads.set(LIGHT_TO_COME, { loaded: 0, total: 0 });
    const file = await this.fetchModel(HALL_FILE);
    if (!file) {
      this.downloads.delete(LIGHT_TO_COME);
      return;
    }
    const hall = new Hall(file.root, (name) => this.report('missing-target', name));
    // The light of a hall that Blender baked comes in pictures next to its file: that of its lamps, and that of
    // its light walls. Both count before either reports, and they come together.
    const pictures = [hall.baked, hall.wallsLight].map((named) =>
      named ? folderOf(HALL_FILE) + named.picture : null,
    );
    for (const picture of pictures) {
      if (picture) {
        this.downloads.set(picture, { loaded: 0, total: 0 });
      }
    }
    this.downloads.delete(LIGHT_TO_COME);
    const [light, wallsLight] = await Promise.all(
      pictures.map((picture) => (picture && !this.disposed ? this.fetchPicture(picture) : null)),
    );
    if (this.disposed) {
      // The visitor left the page while a file was on its way.
      light?.dispose();
      wallsLight?.dispose();
      hall.dispose();
      return;
    }
    if (light) {
      hall.useBakedLight(light);
    }
    if (wallsLight) {
      // Without the picture of light it frees this one again.
      hall.useWallsLight(wallsLight);
    }
    hall.useLampShadows(this.lampShadows);
    const path = new HallPath(
      hall.camera,
      hall.bays.map((bay) => bay.side),
    );
    const walk = new HallWalk(path.last);
    // The hall lies on its own floor, whose light Blender baked with the rest: it mirrors nothing.
    const at = hall.probePoints;
    const hallLight = {
      light: this.lightOf(hall, at.hall ?? middleOf(hall)),
      walls: this.wallsNow(),
    };
    const streetLight = at.street ? this.lightOf(hall, at.street) : null;
    this.stage = { hall, path, walk, hallLight, streetLight, bayLight: null };
    hall.reflect(hallLight.light.texture, streetLight?.texture ?? null);
    this.scene.add(hall.root);
    this.useKit(this.kit);
    this.scene.environment = hallLight.light.texture;
    this.scene.environmentIntensity = LIGHT_STRENGTH;

    walk.cutTo(this.hallPosition);
    this.walkedTo(walk.position);
    this.loop.invalidate();
  }

  /**
   * Puts a car into its bay: first its light model, and then the detailed one. A call for a bay waits for the one
   * before it, and then does what is left.
   *
   * @returns When the light model is shown, or did not come, and when everything is done.
   */
  private park(car: BayCar): { shown: Promise<void>; done: Promise<void> } {
    let showing!: () => void;
    const shown = new Promise<void>((resolve) => (showing = resolve));
    const done = (this.parking.get(car.anchor) ?? Promise.resolve())
      .then(() => this.parkNow(car, showing))
      .finally(showing);
    this.parking.set(car.anchor, done);
    return { shown, done };
  }

  private async parkNow(car: BayCar, shown: () => void): Promise<void> {
    if (this.disposed) {
      return;
    }
    const far =
      this.parked.get(car.anchor)?.far?.file === farOf(car.assetFolder)
        ? null
        : await this.fetchCar(farOf(car.assetFolder));
    // Only the hall knows where the bay is, and it may still be on its way.
    await this.fetching;
    const bay = this.stage && !this.disposed ? this.stage.hall.anchor(car.anchor) : null;
    // The wall waits for its typeface, and the car does not wait for the wall.
    const wall = bay && this.stage ? this.raiseWall(car, this.stage.hall) : null;
    if (far) {
      this.put(far, car.anchor, bay);
    }
    shown();

    const wanted = this.fileOf(car.assetFolder);
    if (bay && this.parked.get(car.anchor)?.detailed?.file !== wanted) {
      const detailed = await this.fetchCar(wanted);
      if (detailed) {
        this.put(detailed, car.anchor, this.disposed ? null : bay);
      }
    }
    await wall;
  }

  /**
   * Puts up the light wall behind a car, or gives the wall that stands there the car's new name. Its picture waits
   * for the typeface, so a new wall fades up a moment after its car is shown, if the walls are lit.
   */
  private async raiseWall(car: BayCar, hall: Hall): Promise<void> {
    const standing = this.walls.get(car.anchor);
    if (standing?.text === car.wallText) {
      return;
    }
    const point = hall.anchor(wallPointOf(car.anchor));
    if (!point) {
      return;
    }
    const spec = wallSpec(point);
    const pattern = await this.drawWall(car.wallText, spec).catch(() => null);
    const asked = this.cars.find((other) => other.anchor === car.anchor);
    if (!pattern || this.disposed || asked?.wallText !== car.wallText) {
      // It could not be drawn, the visitor has left, or the page asks for another name meanwhile.
      pattern?.texture.dispose();
      return;
    }
    const effects = this.chosen.get(car.slug) ?? car.effects;
    if (standing) {
      standing.wall.usePattern(pattern);
      standing.text = car.wallText;
      this.dressWall(standing.wall, effects, this.glides);
      this.relight();
    } else {
      const wall = new LightWall(spec, pattern);
      this.dressWall(wall, effects, atOnce);
      point.add(wall.mesh);
      this.walls.set(car.anchor, { wall, text: car.wallText });
      if (this.wallsLit) {
        wall.fade('up');
      }
    }
    this.keepChanging();
  }

  /**
   * Puts a model of a car into its bay, if the page still wants it there on this level, and frees what it
   * replaces. The detailed model takes the place of the light one, which stays, hidden, for when the car is seen
   * from afar again.
   */
  private put(model: CarModel, anchor: string, bay: Object3D | null): void {
    const car = this.cars.find((asked) => asked.anchor === anchor);
    const wanted = car && (model.detailed ? this.fileOf(car.assetFolder) : farOf(car.assetFolder));
    if (!bay || !car || model.file !== wanted) {
      // The bay is missing, the visitor has left, or the page or the level asks for another model meanwhile.
      freeModel(model.root);
      return;
    }
    const before = this.parked.get(anchor) ?? { far: null, detailed: null };
    // A model of another car goes: the page has put a new car into this bay.
    const ofThisCar = (other: CarModel | null) =>
      other && folderOf(other.file) === folderOf(model.file) ? other : null;
    const now: BayModels = model.detailed
      ? { far: ofThisCar(before.far), detailed: model }
      : { far: model, detailed: ofThisCar(before.detailed) };
    for (const other of [before.far, before.detailed]) {
      if (other && other !== now.far && other !== now.detailed) {
        other.root.removeFromParent();
        freeModel(other.root);
      }
    }

    const effects = this.chosen.get(car.slug) ?? car.effects;
    this.dress(model, effects, atOnce);
    model.root.name = model.file;
    model.root.visible = model.detailed || !now.detailed;
    if (now.far && now.detailed) {
      now.far.root.visible = false;
    }
    if (model.root.visible) {
      // The shadow and the accent light follow the model that is shown. Measured before the model stands in the
      // bay, it has the bay's directions.
      this.shadows.lay(bay, model.root);
      this.accentIn(anchor, bay, effects).fit(model.root);
    }
    // A child of the bay stands where the bay is, turned as the bay is turned.
    bay.add(model.root);
    if (model.root.visible && this.stage) {
      // The shadows under the bay's lamps follow the model that is shown, as it stands in its bay.
      this.lampShadows.cast(
        model.root,
        bay,
        this.stage.hall.bayLamps(anchor),
        ({ scene, camera, width, height }) =>
          this.painter.paintPicture(scene, camera, width, height),
      );
    }
    this.lightTheBay(anchor, bay);
    this.parked.set(anchor, now);
    // The accent light may glide to the colour of a new car in the bay.
    this.keepChanging();
  }

  /**
   * The accent light around the car in a bay, made when the first car comes, in the colour of the car's option. It
   * lies in the bay and not in the car, so that it casts no shadow. For a car that takes the bay later, it glides
   * to the new colour, as the light wall does.
   */
  private accentIn(anchor: string, bay: Object3D, effects: readonly OptionEffect[]): AccentLight {
    const lying = this.accents.get(anchor);
    if (lying) {
      // For the detailed model of the same car, its colour is already there or on its way.
      this.dressAccent(lying, effects, this.glides);
      return lying;
    }
    const accent = new AccentLight();
    this.dressAccent(accent, effects, atOnce);
    bay.add(accent.mesh);
    this.accents.set(anchor, accent);
    return accent;
  }

  /**
   * Changes a model as the options of its car say (section 2.6 of PLAN.md). What the detailed model lacks is
   * reported, once: the light model may lack wheels and parts of its own, because it is one shape.
   */
  private dress(model: CarModel, effects: readonly OptionEffect[], motion: Motion): void {
    for (const effect of effects) {
      const name = effect.targetName;
      if (effect.targetKind === 'wall') {
        // The light wall stands in the bay and not in the model: dressWall changes it.
        continue;
      }
      if (MADE_BY_THE_ENGINE.has(name) || model.parts.has(effect.targetKind, name)) {
        handlerFor(effect.action)?.apply(effect, model.parts, motion);
      } else if (model.detailed && !model.missing.has(name)) {
        model.missing.add(name);
        this.report('missing-target', `${name} in ${model.file}`);
      }
    }
  }

  /** Changes the accent light around a car as the options of the car say. */
  private dressAccent(accent: AccentLight, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], accentColor: accent.color };
    for (const effect of effects) {
      if (effect.targetKind === 'light') {
        handlerFor(effect.action)?.apply(effect, targets, motion);
      }
    }
  }

  /** Changes the light wall behind a car as the options of the car say. */
  private dressWall(wall: LightWall, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], wallColor: wall.color };
    for (const effect of effects) {
      if (effect.targetKind === 'wall') {
        handlerFor(effect.action)?.apply(effect, targets, motion);
      }
    }
  }

  /** Lets frames follow one another while colours glide or walls fade, and draws the next one. */
  private keepChanging(): void {
    if (this.glides.moving || this.wallsMoving()) {
      this.endChanging ??= this.loop.keepRunning();
    }
    this.loop.invalidate();
  }

  private wallsMoving(): boolean {
    return [...this.walls.values()].some(({ wall }) => wall.moving);
  }

  /**
   * Moves the glides and the fades on. While a light wall changes, the pictures of light are made again as often
   * as the level allows, and once more when everything has come to rest.
   */
  private change(elapsedMs: number): void {
    this.glides.advance(elapsedMs);
    for (const [bay, { wall }] of this.walls) {
      wall.advance(elapsedMs);
      // Its light on the floor, the brick and the boards follows its colour and its fade.
      this.stage?.hall.lightWall(wallPointOf(bay), wall.color, wall.radiance);
    }
    this.sinceRelit += elapsedMs;
    const still = !this.glides.moving && !this.wallsMoving();
    const every = this.kit.relightEveryMs;
    if (still || (every !== null && this.sinceRelit >= every)) {
      this.relight();
    }
    if (still) {
      this.endChanging?.();
      this.endChanging = null;
    }
  }

  /**
   * Makes a picture of light again where the light walls have changed since it was made: the picture that the
   * cars mirror, and the one that the steel mirrors, so that the columns show a wall's colour (section 2.4 of
   * PLAN.md).
   */
  private relight(): void {
    this.sinceRelit = 0;
    const stage = this.stage;
    if (!stage) {
      return;
    }
    const walls = this.wallsNow();
    const { hall, hallLight, bayLight } = stage;
    if (hallLight.walls !== walls) {
      stage.hallLight = {
        light: this.lightOf(hall, hall.probePoints.hall ?? middleOf(hall)),
        walls,
      };
      hall.reflect(stage.hallLight.light.texture, stage.streetLight?.texture ?? null);
      hallLight.light.dispose();
    }
    if (bayLight && bayLight.walls !== walls) {
      const light = this.lightOf(hall, bayLight.from, hall.keyDiscs(bayLight.anchor));
      stage.bayLight = { ...bayLight, light, walls };
      bayLight.light.dispose();
    }
    this.scene.environment = (stage.bayLight ?? stage.hallLight).light.texture;
    this.loop.invalidate();
  }

  /** What the light walls show, as far as a picture of light sees it: their names, colours and brightness. */
  private wallsNow(): string {
    return [...this.walls.values()]
      .map(({ wall, text }) => `${text} ${wall.color.getHexString()} ${wall.open.toFixed(2)}`)
      .join(' | ');
  }

  /** The file of a car on the current level. */
  private fileOf(folder: string): string {
    return `${folder}/${this.kit.car}.glb`;
  }

  /** Fetches a model of a car and dresses it in the paint of the app. One that does not come is reported. */
  private async fetchCar(file: string): Promise<CarModel | null> {
    const model = await this.fetchModel(file);
    if (!model) {
      return null;
    }
    usePaint(model.root);
    return {
      ...model,
      detailed: !model.file.endsWith('/far.glb'),
      parts: new PartIndex(model.root),
      missing: new Set(),
    };
  }

  /** Fetches a model. One that does not come is reported, and the answer is empty. */
  private async fetchModel(file: string): Promise<Model | null> {
    // The file counts from now on, with its size unknown: the total must not grow while the bar fills.
    this.downloads.set(file, { loaded: 0, total: 0 });
    try {
      const root = await this.loadModel(MODELS + file, (loaded, total) =>
        this.downloaded(file, loaded, total),
      );
      return { file, root };
    } catch {
      this.report('model-failed', file);
      return null;
    }
  }

  /** Fetches a picture below /models/, which the loading screen counts as it counts a model. */
  private async fetchPicture(file: string): Promise<Texture | null> {
    this.downloads.set(file, { loaded: 0, total: 0 });
    try {
      return await this.loadPicture(MODELS + file, (loaded, total) =>
        this.downloaded(file, loaded, total),
      );
    } catch {
      this.report('model-failed', file);
      return null;
    }
  }

  /** Tells the loading screen how much of all files has come. While one file does not know its size, nobody does. */
  private downloaded(file: string, loaded: number, total: number): void {
    this.downloads.set(file, { loaded, total });
    const all = [...this.downloads.values()];
    const sum = (part: 'loaded' | 'total') =>
      all.reduce((sum, download) => sum + download[part], 0);
    this.events.emit('progress', {
      loaded: sum('loaded'),
      total: all.some((download) => download.total === 0) ? 0 : sum('total'),
    });
  }

  /**
   * A picture of the hall that lights what mirrors it, seen from one point. It shows the hall in its baked light,
   * lamps included, under its sky and among its trees: so the cars and the steel mirror its walls, its floor and
   * its ceiling as they are lit, and are lit by them. The light walls are in it as brightly as they glow at that
   * moment, each in its colour. Steel, shades and glass have no light of their own in that picture, so they are
   * left out of it. Each lens shows only where its light goes, as seen from that point.
   *
   * @param from For the hall and the street, the points of the file. For a bay, above its car.
   * @param spotlights For a bay, its spotlights as discs, and the lamps they stand in for, which are off meanwhile.
   */
  private lightOf(
    hall: Hall,
    from: Vector3,
    spotlights: { discs: LightBank; keys: number[] } | null = null,
  ): Light {
    const shown = new Scene();
    const walls = [...this.walls.values()].map(({ wall }) => wall.mesh);
    for (const part of [...hall.bakedParts, ...hall.skyParts, hall.lamps.mesh, ...walls]) {
      shown.add(copyOf(part));
    }
    const levels = spotlights?.keys.map((key) => hall.lamps.level(key)) ?? [];
    spotlights?.keys.forEach((key) => hall.lamps.set(key, 0));
    if (spotlights) {
      shown.add(spotlights.discs.mesh);
    }
    try {
      return this.painter.makeLight(shown, from);
    } finally {
      spotlights?.keys.forEach((key, index) => hall.lamps.set(key, levels[index]));
      spotlights?.discs.dispose();
    }
  }

  /**
   * Lets the cars mirror the picture of the bay of the car that was put there last, made once for each bay.
   * Seen from above its car, the bay's spotlights shine at it, and the car gets their light: from the middle of
   * the floor they face away, and give the car none. Each bay gets its own picture in milestone 9, when the hall
   * has more than one car.
   */
  private lightTheBay(anchor: string, bay: Object3D): void {
    if (!this.stage || this.stage.bayLight?.anchor === anchor) {
      return;
    }
    const { hall } = this.stage;
    const from = bay.getWorldPosition(new Vector3()).add(new Vector3(0, ABOVE_THE_BAY_M, 0));
    const light = this.lightOf(hall, from, hall.keyDiscs(anchor));
    this.stage.bayLight?.light.dispose();
    this.stage.bayLight = { anchor, from, light, walls: this.wallsNow() };
    this.scene.environment = light.texture;
  }

  /** Applies what a quality level changes. The new number of pixels follows with the next picture. */
  private useKit(kit: StageKit): void {
    this.kit = kit;
    this.painter.setBloom(kit.bloom);
    if (this.stage?.hall.glow) {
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

  /**
   * Lets the wheel, a drag or a key move the visitor: in the hall, once it is there, and while the canvas shows
   * it. Behind the other pages the canvas lies hidden, and the hall is still the engine's place.
   *
   * @returns Whether the walk took the move.
   */
  private walk(move: (walk: HallWalk) => void): boolean {
    if (!this.stage || this.place?.at !== 'hall' || !this.canvasSize) {
      return false;
    }
    const { walk } = this.stage;
    move(walk);
    this.walkedTo(walk.position);
    if (walk.moving) {
      this.endMoving ??= this.loop.keepRunning();
    }
    this.loop.invalidate();
    return true;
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

  /**
   * Puts the camera where the place says: outside, at a view of a car, or at the hall position. Until the hall
   * is there, it waits in the doorway.
   */
  private aimCamera(): void {
    if (!this.stage) {
      return;
    }
    const pose = this.poseOf(this.place, this.stage);
    this.camera.position.copy(pose.at);
    this.camera.quaternion.copy(pose.quaternion);
    if (this.camera.fov !== pose.fovDeg) {
      this.camera.fov = pose.fovDeg;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Where the camera stands for a place. Outside, it takes the lens of the hall. */
  private poseOf(place: Destination | null, { hall, path }: Stage): CarPose {
    if (place?.at === 'entrance') {
      return { ...hall.outside, fovDeg: HALL_LENS };
    }
    const atCar = place?.at === 'car' || place?.at === 'configure';
    return (
      (atCar ? this.viewOf(place.slug, place.view) : null) ?? {
        ...path.poseAt(this.hallPosition),
        fovDeg: HALL_LENS,
      }
    );
  }

  /** Where the camera stands for a view of a car. Empty when the car or its points are not in the hall. */
  private viewOf(slug: string, view: CarView): CarPose | null {
    const car = this.cars.find((asked) => asked.slug === slug);
    const hall = this.stage?.hall;
    if (!car || !hall) {
      return null;
    }
    // Each bay has its light wall, by the names of section 3.3 of PLAN.md: Bay_01 and Wall_Bay_01.
    const bay = hall.anchor(car.anchor);
    const wall = hall.anchor(wallPointOf(car.anchor));
    return bay && wall ? carPose(carPlace(bay, wall), view) : null;
  }

  private frame(elapsedMs: number): void {
    if (this.endChanging) {
      this.change(elapsedMs);
    }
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
    const second = this.meter?.add(elapsedMs);
    if (second) {
      this.events.emit('measured', { ...second, ...this.painter.cost() });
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
      const pixelRatio = pixelRatioFor(width, height, this.deviceRatio(), this.level);
      this.painter.resize({ width, height, pixelRatio });
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    this.painter.setExposure(this.stage?.hall.exposureFor(this.camera.position) ?? 1);
    this.painter.paint(this.scene, this.camera);
    this.frames++;
  }

  private report(kind: EngineEvents['problem']['kind'], detail: string): void {
    this.problems.push(`${kind}: ${detail}`);
    this.events.emit('problem', { kind, detail });
  }

  /** The model files in the picture: of each car the one that is shown. */
  private models(): string[] {
    const cars = [...this.parked.values()].flatMap(({ far, detailed }) => {
      const shown = detailed ?? far;
      return shown ? [shown.file] : [];
    });
    return [...(this.stage ? [HALL_FILE] : []), ...cars].sort();
  }

  private state(): ShowroomState {
    return {
      place: this.place,
      arrived: this.arrived,
      hallPosition: this.hallPosition,
      quality: this.level,
      frames: this.frames,
      memory: this.painter.memory(),
      models: this.models(),
      walls: [...this.walls.entries()].map(([bay, { wall, text }]) => ({
        bay,
        text,
        ...wall.drawn,
        open: Math.round(wall.open * 100) / 100,
        color: `#${wall.color.getHexString()}`,
      })),
      problems: this.problems,
    };
  }
}

/**
 * The middle of the hall's floor at the height of the eye, where the picture that the steel mirrors is made when the
 * file has no point for it.
 */
function middleOf(hall: Hall): Vector3 {
  return hall.ground.getCenter(new Vector3()).setY(hall.camera.doors.y);
}

/** The folder of a file below /models/, for the files that lie next to it. */
function folderOf(file: string): string {
  return file.slice(0, file.lastIndexOf('/') + 1);
}

/**
 * A second object for the same mesh, where the mesh stands in the hall, because an object can only be in one
 * scene. Both share shape and material, so the copy costs no memory.
 */
function copyOf(mesh: Mesh): Mesh {
  const copy = new Mesh(mesh.geometry, mesh.material);
  copy.name = mesh.name;
  mesh.updateWorldMatrix(true, false);
  mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
  return copy;
}
