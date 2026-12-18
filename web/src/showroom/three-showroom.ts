import {
  Box3,
  Color,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Texture,
  Vector3,
} from 'three';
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
import { CarsFloor, darkConcrete, Floor, FloorKind, HallFloor, MatteFloor } from './stage/floor';
import { freeModel } from './stage/free-model';
import { Hall } from './stage/hall';
import { DETAILED_CAR, LAYER_NAMES, MIRROR_ONLY, SHADOWS } from './stage/layers';
import { loadGlb, LoadModel } from './stage/load-model';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';
const HALL_FILE = 'hall/v1/hall.glb';
/** The name of a hall to try: small letters, digits and dashes, so that it can only name a folder in designs/. */
const DESIGN_NAME = /^[a-z0-9-]+$/;

/** How strongly the picture of the lamps lights the hall. With 2 the walls are about as bright as in the video. */
const LIGHT_STRENGTH = 2;
/**
 * How strongly the pictures of a gallery light it: as light does, so that no wall is brighter than the lamp that
 * lights it. Its lamps are large and need no more. With 2, the white walls of a gallery came out as bright as
 * its glowing ceiling.
 */
const GALLERY_LIGHT_STRENGTH = 1;

/** The lens in the hall, in degrees (section 3.3 of PLAN.md). Every view of a car brings its own. */
const HALL_LENS = 38;

/** What the engine takes from the browser. Tests hand in their own parts. */
export interface ShowroomParts {
  /** The level to start on. */
  quality: Quality;
  /** Draws frame after frame and reports what the frames cost, for the ?perf panel. */
  measure: boolean;
  /**
   * A hall to try instead of the hall of the site, by its folder below /models/hall/designs/. Another name than
   * one of small letters, digits and dashes loads the hall of the site. Temporary, for the design round of
   * milestone 4: task 7 removes it once a hall is picked.
   */
  design: string;
  /** The floor to try. Temporary as well: task 7 keeps the floor that is picked, and removes the others. */
  floor: FloorKind;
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
  floor: HallFloor;
  path: HallPath;
  walk: HallWalk;
  light: Light;
}

/** A model that has come, and its file below /models/, for example "stand-in/v1/hero.glb". */
interface Model {
  file: string;
  root: Object3D;
}

/**
 * Each car stands in its bay twice: the visitor sees the detailed copy (hero or lite, as the level says), and the
 * floor mirrors the far copy, which is cheaper to draw a second time.
 */
type CarCopy = 'detailed' | 'far';
const COPIES: readonly CarCopy[] = ['detailed', 'far'];
type ParkedCar = Record<CarCopy, Model | null>;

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
  private readonly stopWatching: () => void;
  private readonly stopListening: () => void;
  private readonly hideState: () => void;
  /** The hall's file below /models/: the hall of the site, or a design to try. */
  private readonly hallFile: string;
  /** The floor asked for. A gallery turns "polished" into "matte" when it arrives. */
  private floorKind: FloorKind;
  /** Sums up the frames of each second. Only when the engine measures, for the ?perf panel. */
  private readonly meter: FrameMeter | null;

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
  /** The cars that the page asked for last. A new level fetches their detailed copies again. */
  private cars: readonly BayCar[] = [];
  /** The cars that stand in the hall, by the name of their bay. */
  private readonly parked = new Map<string, ParkedCar>();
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
    this.hallFile = hallFileOf(parts.design);
    this.floorKind = parts.floor ?? 'polished';
    this.kit = createStageKit(this.level, this.floorKind);
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.loadModel = parts.loadModel ?? loadGlb;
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
    // The visitor sees the hall, the one detailed car and the shadows under the cars. The floor's mirror image
    // shows a simpler copy of the car, and no shadow.
    this.camera.layers.enable(DETAILED_CAR);
    this.camera.layers.enable(SHADOWS);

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
    this.useKit(createStageKit(this.level, this.floorKind));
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
      for (const model of [car.detailed, car.far]) {
        model?.root.removeFromParent();
        if (model) freeModel(model.root);
      }
    }
    this.parked.clear();
    // The shadows too: they all share one shape, which the hall would free once for each of them.
    this.shadows.dispose();
    this.stage?.light.dispose();
    this.stage?.floor.dispose();
    this.stage?.hall.dispose();
    this.stage = null;
    this.painter.dispose();
  }

  private async fetchHall(): Promise<void> {
    const file = await this.fetchModel(this.hallFile);
    if (!file) {
      return;
    }
    const hall = new Hall(file.root, (name) => this.report('missing-target', name));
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
    if (hall.gallery && this.floorKind === 'polished') {
      // A gallery never mirrors its lamps (docs/hall-brief.md): without a floor asked for, it is matte.
      this.floorKind = 'matte';
      this.kit = createStageKit(this.level, this.floorKind);
    }
    const floor = floorFor(this.floorKind, hall);
    const strength = hall.gallery ? GALLERY_LIGHT_STRENGTH : LIGHT_STRENGTH;
    this.stage = { hall, floor, path, walk, light: this.lightOf(hall, strength) };
    this.scene.add(hall.root, floor.mesh);
    this.useKit(this.kit);
    this.scene.environment = this.stage.light.texture;
    this.scene.environmentIntensity = strength;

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
    const wanted = this.filesOf(car.assetFolder);
    const parked = this.parked.get(car.anchor);
    const missing = COPIES.filter((copy) => parked?.[copy]?.file !== wanted[copy]);
    if (missing.length === 0 || this.disposed) {
      return;
    }
    const models = await Promise.all(missing.map((copy) => this.fetchModel(wanted[copy])));
    // Only the hall knows where the bay is, and it may still be on its way.
    await this.fetching;
    const bay = this.stage && this.stage.hall.anchor(car.anchor);
    missing.forEach((copy, index) => {
      const model = models[index];
      if (model) {
        this.put(model, copy, car.anchor, bay);
      }
    });
  }

  /** Puts a copy of a car into its bay if it is still wanted there, and frees the copy it replaces. */
  private put(model: Model, copy: CarCopy, anchor: string, bay: Object3D | null): void {
    const folder = model.file.slice(0, model.file.lastIndexOf('/'));
    if (!bay || this.filesOf(folder)[copy] !== model.file) {
      // The bay is missing, the visitor has left, or the visitor has changed the level meanwhile.
      freeModel(model.root);
      return;
    }
    model.root.name = model.file;
    model.root.traverse((part) =>
      part.layers.set(copy === 'detailed' ? DETAILED_CAR : MIRROR_ONLY),
    );
    if (copy === 'detailed') {
      // The shadow follows the car that the visitor sees. Measured before the car stands in the bay, the box
      // has the bay's directions.
      this.shadows.lay(bay, new Box3().setFromObject(model.root));
    }
    // A child of the bay stands where the bay is, turned as the bay is turned.
    bay.add(model.root);

    const parked = this.parked.get(anchor) ?? { detailed: null, far: null };
    const replaced = parked[copy];
    replaced?.root.removeFromParent();
    if (replaced) freeModel(replaced.root);
    parked[copy] = model;
    this.parked.set(anchor, parked);
    this.loop.invalidate();
  }

  /** The two files of a car on the current level. */
  private filesOf(folder: string): Record<CarCopy, string> {
    return { detailed: `${folder}/${this.kit.car}.glb`, far: `${folder}/far.glb` };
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
   * The picture that lights the hall, seen from the middle of its floor at the height of the eye. For the hall
   * of milestone 3 it shows its strips and panels. A gallery is pictured twice: the first picture shows its
   * lamps alone and lights the room, and the second shows that lit room. So the cars mirror bright walls, and
   * the ceiling between the lamps gets the light that the floor and the walls throw back, as in a real room. A
   * darker room throws back less, without a number for it.
   *
   * @param strength How strongly the picture lights the hall, and the first picture of a gallery its room.
   */
  private lightOf(hall: Hall, strength: number): Light {
    const middle = hall.ground.getCenter(new Vector3()).setY(hall.camera.doors.y);
    const lamps = new Scene();
    for (const bank of hall.lamps) {
      lamps.add(copyOf(bank.mesh));
    }
    const light = this.painter.makeLight(lamps, middle);
    if (!hall.gallery) {
      return light;
    }
    hall.useLight(light.texture, strength);
    const room = litRoom(hall, light.texture, strength);
    const lit = this.painter.makeLight(room.scene, middle);
    room.dispose();
    hall.useLight(lit.texture, strength);
    light.dispose();
    return lit;
  }

  /** Applies what a quality level changes. The new size of the mirror image follows with the next picture. */
  private useKit(kit: StageKit): void {
    this.kit = kit;
    this.painter.setBloom(kit.bloom);
    if (this.stage) {
      // A floor without a mirror image has nothing to show.
      this.stage.floor.show(this.camera, kit.mirror?.shows ?? []);
      if (this.stage.hall.glow) {
        this.stage.hall.glow.visible = kit.paintedGlow;
      }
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
      const { mirror } = this.kit;
      if (mirror) {
        // As many pixels as the canvas gets: Three.js rounds down too.
        this.stage?.floor.fit(
          Math.floor(width * pixelRatio),
          Math.floor(height * pixelRatio),
          mirror.share,
        );
      }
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

  /** The model files in the picture. */
  private models(): string[] {
    const cars = [...this.parked.values()].flatMap((car) => [car.detailed?.file, car.far?.file]);
    return [this.stage ? this.hallFile : undefined, ...cars]
      .filter((file) => file !== undefined)
      .sort();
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
      floor: this.stage && {
        kind: this.floorKind,
        mirrors: this.stage.floor.mirrors(this.camera).map((layer) => LAYER_NAMES[layer]),
      },
      problems: this.problems,
    };
  }
}

/** The floor of the kind asked for, in the look of the hall's file when it brings one. */
function floorFor(kind: FloorKind, hall: Hall): HallFloor {
  const look = hall.floorLook ?? undefined;
  switch (kind) {
    case 'matte':
      return new MatteFloor(hall.ground, look);
    case 'cars':
      return new CarsFloor(hall.ground, look);
    default:
      return new Floor(hall.ground);
  }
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

/**
 * The room of a gallery for its second picture: every part that light cannot pass through, lamps included, on a
 * floor of the hall's look where the engine's floor lies, lit by the picture of the lamps. Pools of light and
 * glass are left out. Only the floor is made for this picture: dispose() frees it.
 *
 * @param strength How strongly the picture of the lamps lights the room, as it will light the hall.
 */
function litRoom(
  hall: Hall,
  light: Texture,
  strength: number,
): { scene: Scene; dispose: () => void } {
  const scene = new Scene();
  scene.environment = light;
  scene.environmentIntensity = strength;
  hall.root.traverseVisible((part) => {
    if (part instanceof Mesh && ![part.material].flat().some((material) => material.transparent)) {
      scene.add(copyOf(part));
    }
  });
  const { colour, roughness } = hall.floorLook ?? darkConcrete();
  const size = hall.ground.getSize(new Vector3());
  const floor = new Mesh(
    new PlaneGeometry(size.x, size.z),
    new MeshStandardMaterial({
      name: 'Floor_For_The_Light',
      color: colour,
      roughness,
      metalness: 0,
    }),
  );
  floor.name = 'Floor';
  // A plane stands upright and faces +Z. Laid down, it faces up.
  floor.rotation.x = -Math.PI / 2;
  floor.position.copy(hall.ground.getCenter(new Vector3())).setY(hall.ground.min.y);
  scene.add(floor);
  return {
    scene,
    dispose: () => {
      floor.geometry.dispose();
      floor.material.dispose();
    },
  };
}

/** The file of the hall to load: a design to try, if its name is one, or else the hall of the site. */
function hallFileOf(design: string | undefined): string {
  return design !== undefined && DESIGN_NAME.test(design)
    ? `hall/designs/${design}/hall.glb`
    : HALL_FILE;
}
