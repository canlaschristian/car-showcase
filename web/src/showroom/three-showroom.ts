import { Color, Mesh, Object3D, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { carPlace, CarPose, carPose } from './camera/car-view';
import { listenToVisitor } from './camera/hall-input';
import { HallPath } from './camera/hall-path';
import { HallWalk } from './camera/hall-walk';
import { BayCar, CarView, Destination, EngineEvents, Quality, ShowroomEngine } from './contract';
import { Emitter } from './events';
import { exposeState, ShowroomState } from './probe';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { FrameMeter } from './render/frame-meter';
import { Light, Painter, webglPainter } from './render/painter';
import { createStageKit, StageKit } from './render/stage-kit';
import { watchSize } from './render/watch-size';
import { ContactShadows } from './stage/contact-shadow';
import { freeModel } from './stage/free-model';
import { Hall } from './stage/hall';
import { LightBank } from './stage/lights';
import { loadGlb, LoadModel, LoadPicture, readPicture } from './stage/load-model';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';
const HALL_FILE = 'hall/v2/hall.glb';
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
}

/** The hall with everything that exists only once it is loaded. */
interface Stage {
  hall: Hall;
  path: HallPath;
  walk: HallWalk;
  /** The picture of the whole hall, which its steel, shades and glass mirror. */
  light: Light;
  /** The picture of the bay of the car that was put there last, which the cars mirror. */
  bayLight: { anchor: string; light: Light } | null;
}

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
  /** The car that stands in each bay, by the name of the bay: hero or lite, as the level says. */
  private readonly parked = new Map<string, Model>();
  /** The soft dark patch under each car. */
  private readonly shadows = new ContactShadows();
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
    // The cars come together with the hall, so that the loading screen soon knows how much is to come.
    await Promise.all([this.fetching, ...cars.map((car) => this.park(car))]);
    this.arriveWhenLoaded();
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

  applyEffects(): void {
    // Options follow in milestones 5 and 7.
  }

  setCoveredArea(): void {
    // The panel follows in milestone 7.
  }

  /** Until milestone 10 the engine does not choose a level by itself, so "auto" means High. */
  setQuality(level: Quality | 'auto'): void {
    this.level = level === 'auto' ? 'high' : level;
    this.useKit(createStageKit(this.level));
    // The level may want other detailed cars. The old ones stay until the new ones have come.
    for (const car of this.cars) {
      void this.park(car);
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
    for (const car of this.parked.values()) {
      car.root.removeFromParent();
      freeModel(car.root);
    }
    this.parked.clear();
    // The shadows too: they all share one shape, which the hall would free once for each of them.
    this.shadows.dispose();
    this.stage?.light.dispose();
    this.stage?.bayLight?.light.dispose();
    this.stage?.hall.dispose();
    this.stage = null;
    this.painter.dispose();
  }

  private async fetchHall(): Promise<void> {
    // The picture of light comes after the file and counts from now on, so that the total does not grow.
    this.downloads.set(LIGHT_TO_COME, { loaded: 0, total: 0 });
    const file = await this.fetchModel(HALL_FILE);
    this.downloads.delete(LIGHT_TO_COME);
    if (!file) {
      return;
    }
    const hall = new Hall(file.root, (name) => this.report('missing-target', name));
    // The light of a hall that Blender baked comes in a picture next to its file.
    const light =
      hall.baked && !this.disposed
        ? await this.fetchPicture(folderOf(HALL_FILE) + hall.baked.picture)
        : null;
    if (this.disposed) {
      // The visitor left the page while a file was on its way.
      light?.dispose();
      hall.dispose();
      return;
    }
    if (light) {
      hall.useBakedLight(light);
    }
    const path = new HallPath(
      hall.camera,
      hall.bays.map((bay) => bay.side),
    );
    const walk = new HallWalk(path.last);
    // The hall lies on its own floor, whose light Blender baked with the rest: it mirrors nothing.
    const middle = hall.ground.getCenter(new Vector3()).setY(hall.camera.doors.y);
    this.stage = { hall, path, walk, light: this.lightOf(hall, middle), bayLight: null };
    hall.reflect(this.stage.light.texture);
    this.scene.add(hall.root);
    this.useKit(this.kit);
    this.scene.environment = this.stage.light.texture;
    this.scene.environmentIntensity = LIGHT_STRENGTH;

    walk.cutTo(this.hallPosition);
    this.walkedTo(walk.position);
    this.loop.invalidate();
  }

  /** Puts a car into its bay. A call for a bay waits for the one before it, and then does what is left. */
  private park(car: BayCar): Promise<void> {
    const parking = (this.parking.get(car.anchor) ?? Promise.resolve()).then(() =>
      this.parkNow(car),
    );
    this.parking.set(car.anchor, parking);
    return parking;
  }

  private async parkNow(car: BayCar): Promise<void> {
    const wanted = this.fileOf(car.assetFolder);
    if (this.parked.get(car.anchor)?.file === wanted || this.disposed) {
      return;
    }
    const model = await this.fetchModel(wanted);
    // Only the hall knows where the bay is, and it may still be on its way.
    await this.fetching;
    const bay = this.stage && this.stage.hall.anchor(car.anchor);
    if (model) {
      this.put(model, car.anchor, bay);
    }
  }

  /** Puts a car into its bay if it is still wanted there, and frees the car it replaces. */
  private put(model: Model, anchor: string, bay: Object3D | null): void {
    const folder = model.file.slice(0, model.file.lastIndexOf('/'));
    if (!bay || this.fileOf(folder) !== model.file) {
      // The bay is missing, the visitor has left, or the visitor has changed the level meanwhile.
      freeModel(model.root);
      return;
    }
    model.root.name = model.file;
    // The shadow follows the car. Measured before the car stands in the bay, the car has the bay's directions.
    this.shadows.lay(bay, model.root);
    // A child of the bay stands where the bay is, turned as the bay is turned.
    bay.add(model.root);
    this.lightTheBay(anchor, bay);

    const replaced = this.parked.get(anchor);
    replaced?.root.removeFromParent();
    if (replaced) freeModel(replaced.root);
    this.parked.set(anchor, model);
    this.loop.invalidate();
  }

  /** The file of a car on the current level. */
  private fileOf(folder: string): string {
    return `${folder}/${this.kit.car}.glb`;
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
   * lamps included: so the cars and the steel mirror its walls, its floor and its ceiling as they are lit, and are
   * lit by them. Steel, shades and glass have no light of their own in that picture, so they are left out of it.
   * Each lens shows only where its light goes, as seen from that point.
   *
   * @param from For the whole hall, the middle of its floor at the height of the eye. For a bay, above its car.
   * @param spotlights For a bay, its spotlights as discs, and the lamps they stand in for, which are off meanwhile.
   */
  private lightOf(
    hall: Hall,
    from: Vector3,
    spotlights: { discs: LightBank; keys: number[] } | null = null,
  ): Light {
    const shown = new Scene();
    for (const part of [...hall.bakedParts, hall.lamps.mesh]) {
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
    this.stage.bayLight = { anchor, light };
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
    const wall = hall.anchor(car.anchor.replace('Bay_', 'Wall_Bay_'));
    return bay && wall ? carPose(carPlace(bay, wall), view) : null;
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

  /** The model files in the picture. */
  private models(): string[] {
    const cars = [...this.parked.values()].map((car) => car.file);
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
      problems: this.problems,
    };
  }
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
