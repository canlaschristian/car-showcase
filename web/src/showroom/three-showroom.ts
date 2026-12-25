import {
  Box3,
  Color,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Texture,
  Vector2,
  Vector3,
} from 'three';
import { CarPlace, carPlace } from './camera/car-view';
import { alongTheHall, aroundTheCar, Course, fly, towardsLens } from './camera/flight';
import { listenToVisitor } from './camera/hall-input';
import { HallPath } from './camera/hall-path';
import { HallWalk } from './camera/hall-walk';
import {
  applyLens,
  cornersOf,
  coveredPart,
  eachEdge,
  freeAspect,
  freeInPicture,
  freePicture,
  isSameArea,
  lensToFit,
  NOTHING_COVERED,
  Screen,
} from './camera/lens';
import { Opening } from './camera/opening';
import { blendOrbits, Orbit, orbitOf, orbitShot, zoomed } from './camera/orbit';
import { mayFollow, RigState, stateAt } from './camera/rig';
import { blendShots, looking, quaternionOf, Shot, UP } from './camera/shot';
import { StreetView } from './camera/street-view';
import { TurnedCar } from './camera/turned-car';
import { closeTo } from './camera/wheels';
import { usePaint } from './cars/paint';
import { PartIndex } from './cars/part-index';
import { OWN_RIMS, RimSupply, WheelSlots } from './cars/wheel-slots';
import {
  BayCar,
  CarView,
  CoveredArea,
  Destination,
  EngineEvents,
  FileSizes,
  MARKS,
  OptionEffect,
  Quality,
  ShowroomEngine,
} from './contract';
import { atOnce, Glides, Motion } from './effects/glides';
import { handlerFor, Targets } from './effects/handlers';
import { dimLamp } from './effects/intensity-handler';
import { Emitter } from './events';
import { exposeState, ShowroomState } from './probe';
import { Chores, Work } from './render/chores';
import { pixelRatioFor } from './render/drawing-size';
import { browserClock, FrameClock, FrameLoop } from './render/frame-loop';
import { FrameMeter } from './render/frame-meter';
import { Light, Painter, webglPainter } from './render/painter';
import { createStageKit, StageKit } from './render/stage-kit';
import { levelBelow, StepDown } from './render/step-down';
import { watchCard } from './render/watch-card';
import { watchSize } from './render/watch-size';
import { AccentLight } from './stage/accent-light';
import { CarLight } from './stage/car-light';
import { ContactShadows } from './stage/contact-shadow';
import { planDetails } from './stage/detail-plan';
import { Downloads } from './stage/downloads';
import { freeModel } from './stage/free-model';
import { drawFrontSign, DrawSign, FrontSign, SIGN_TEXT, signSpec } from './stage/front-sign';
import { Hall } from './stage/hall';
import { LampShadows } from './stage/lamp-shadows';
import { LightPictures } from './stage/light-pictures';
import { LightWall, sampleWall, wallSpec } from './stage/light-wall';
import { loadGlb, LoadModel, LoadPicture, readPicture } from './stage/load-model';
import { AS_DRAWN, placeName } from './stage/name-place';
import { DrawWall, drawWallPattern, NAME_MIDDLE } from './stage/wall-pattern';

/** The background of the page (section 2.3 of PLAN.md). */
const NIGHT = '#07080A';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';
const HALL_FILE = 'hall/v3/hall.glb';
/**
 * Stands for the hall's pictures of light on the loading screen, until the file of the hall names them, where the page
 * does not know its files. A slash cannot begin the name of a file.
 */
const LIGHT_TO_COME = '/light of the hall';

/**
 * How strongly the picture of the lit hall lights the steel, the shades and the glass: as bright as the light that
 * Blender worked out. The cars have a number of their own (stage/car-light.ts).
 */
const LIGHT_STRENGTH = 1;

/** The lens in the hall and on the street, in degrees (section 3.3 of PLAN.md). Every view of a car brings its own. */
const HALL_LENS = 38;
/**
 * In the hall the camera sees at least this far across, in degrees. On a wide screen 38° high is more, but on an
 * upright phone it would be 23°, and the doorway would show only the front of the first car.
 */
const LEAST_ACROSS_DEG = 45;

/** A cut fades the picture down, and up again, in this long each, in ms: "a short fade" (section 2.5 of PLAN.md). */
const FADE_MS = 150;
/** The light wall of the car that the camera flies to opens this long before it arrives, in ms. */
const OPEN_BEFORE_ARRIVAL_MS = 300;
/** A drag across the whole canvas turns the camera this far around a car, and one over its whole height this far up. */
const TURN_DEG = { across: 180, down: 90 };
/** So many notches of the wheel zoom from the lens of a view to the narrowest. */
const ZOOM_NOTCHES = 10;
/**
 * How fast the picture follows a panel that takes more or less of the canvas, in ms: after this long it has come
 * two thirds of the way, and it never jumps.
 */
const COVER_MS = 120;
/**
 * So many pictures of the hall pass before the time of a new light wall counts, or that of the opening: the first one,
 * and the next, which learns how long the first was on the screen. The first can hold the browser for a while. Counted,
 * that time would light the wall, or open the gate, before anybody sees it.
 */
const PICTURES_BEFORE_TIME_COUNTS = 2;
/** Closer than this, in CSS pixels, the picture is where the panel wants it. */
const COVER_NEAR_PX = 0.5;
/**
 * So many pieces of work each frame does: a single one, so that a fast screen shows no picture twice, and many behind
 * the loading screen, where nothing moves.
 */
const PIECES = { shown: 1, loading: 8 };
/**
 * A frame that comes later than this, in ms, moves things on for no longer: the camera, the gate and the light walls go
 * on from where the visitor saw them last, instead of jumping. Only a single one, amid frames in time: on a computer
 * that needs longer for every picture, a move would never end.
 */
const LATE_FRAME_MS = 100;
/**
 * The first frames of a move bring things on by one frame of a 60 Hz screen at most, in ms, whatever they took. With the
 * place the page changes too, and a phone needs about 0.1 s to build the new one: the camera would make a quarter of its
 * way in the picture after that. A computer that needs longer for every picture shows two more of them.
 */
const FIRST_FRAMES = { count: 2, ms: 17 };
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

/** The hall with everything that exists only once it is loaded. */
interface Stage {
  hall: Hall;
  path: HallPath;
  walk: HallWalk;
  /** A point in the middle of the hall at the height of the eye, and the direction into the hall. */
  middle: { at: Vector3; along: Vector3 };
  /** The camera outside, before the front. */
  street: StreetView;
  /** The pictures of light that everything mirrors. */
  light: LightPictures;
}

/** A bay of the hall, by its name, and where the car in it stands. */
interface Bay {
  anchor: string;
  place: CarPlace;
}

/** At a car, the view that the page asked for, turned as it says. Empty for every other place. */
function carOf(place: Destination | null): TurnedCar | null {
  return place?.at === 'car' || place?.at === 'configure'
    ? new TurnedCar(place.slug, place.view, place.turned ?? null)
    : null;
}

/** Whether the nose of a car points to the right for a camera that looks straight at its light wall: 1, else -1. */
function noseToTheRight({ out, nose }: CarPlace): 1 | -1 {
  return out.clone().cross(nose).dot(UP) < 0 ? -1 : 1;
}

/** Whether two shots show the same picture, to a millimetre and a hundredth of a degree. */
function sameShot(one: Shot, other: Shot): boolean {
  return (
    one.at.distanceTo(other.at) < 0.001 &&
    one.target
      .clone()
      .sub(one.at)
      .normalize()
      .distanceTo(other.target.clone().sub(other.at).normalize()) < 0.00001 &&
    Math.abs(one.lensDeg - other.lensDeg) < 0.01
  );
}

/** The point of the light wall behind a car: Wall_Bay_01 belongs to the bay Bay_01 (section 3.3 of PLAN.md). */
const wallPointOf = (bay: string) => bay.replace('Bay_', 'Wall_Bay_');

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
  /** The wheels of the detailed model, which put on the rims of other cars. The light model has none of its own. */
  wheels: WheelSlots | null;
  /** What its options change: its parts, and its wheels. */
  targets: Targets;
}

/** The hall, and the light that Blender baked for it: that of its lamps, and that of its light walls. */
interface HallFiles {
  hall: Hall;
  lamps: Texture | null;
  wallsLight: Texture | null;
}

/** A car on its way into its bay. */
interface Parking {
  came: Promise<void>;
  shown: Promise<void>;
  done: Promise<void>;
}

/** What stands in a bay: the light model of its car, and the detailed one, which takes its place once it came. */
interface BayModels {
  far: CarModel | null;
  detailed: CarModel | null;
}

/** What an effect changes, for a report: "Body_Paint.roughness", or "Body_Paint.texture". */
const settingOf = ({ targetName, property, action }: OptionEffect) =>
  `${targetName}.${property ?? action}`;

/** The graphics card has dropped everything that it held for the page, and the engine waits for it. */
interface Away {
  /** The level on which that happened. */
  level: Quality;
  /** Whether everything was there, or on its way there. Otherwise the hall and the cars are still being fetched. */
  sent: boolean;
  waitedMs: number;
  /** Ends the frames that count the time. */
  endWaiting: () => void;
  /** Comes when the card is back, or when the visitor has left. */
  over: Promise<void>;
  tell: () => void;
  /** Why it did not stay, when it came back for a moment only. */
  cause?: unknown;
}

/** The file of the light model in the folder of a car. */
const farOf = (folder: string) => `${folder}/far.glb`;

/** The cursor over the canvas, in the words of CSS: an open hand, a closed one, a pointing finger, or the arrow. */
type Hand = 'grab' | 'grabbing' | 'pointer' | '';

/** The engine that draws the hall with Three.js. Angular sees only the methods of ShowroomEngine. */
export class ThreeShowroom implements ShowroomEngine {
  private readonly events = new Emitter<EngineEvents>();
  private readonly scene = new Scene();
  /** The eye is 1.9 m above the floor (section 3.3 of PLAN.md). */
  private readonly camera = new PerspectiveCamera(HALL_LENS, 1, 0.1, 200);
  private readonly canvas: HTMLCanvasElement;
  private readonly makePainter: () => Painter;
  /** Another one takes its place when the graphics card has dropped everything. */
  private painter: Painter;
  private readonly loop: FrameLoop;
  private readonly deviceRatio: () => number;
  private readonly loadModel: LoadModel;
  private readonly loadPicture: LoadPicture;
  private readonly drawWall: DrawWall;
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
  /** Empty while the canvas is hidden. */
  private canvasSize: { width: number; height: number } | null = null;
  private sizeIsNew = false;
  private place: Destination | null = null;
  private arrived = false;
  /** Whether the page has heard since then that the picture is complete. */
  private completed = false;
  private hallPosition = 0;
  /** The state of the camera rig (section 2.4 of PLAN.md). The first address is shown at once. */
  private rig: RigState = 'entrance';
  /** Whether a first place was asked for: that one is shown at once, without a flight. */
  private placed = false;
  /** What the camera shows. Empty until the hall is there. */
  private shot: Shot | null = null;
  /** The move under way. Empty while the camera stands. */
  private course: Course | null = null;
  /** The positions on the dial where the move began and where it ends. The needle goes from one to the other. */
  private needle = { from: 0, to: 0 };
  /** During a move around a car: its slug, and the views as numbers that the move goes from and to. */
  private around: { slug: string; from: Orbit; to: Orbit } | null = null;
  /** At a car: the view that the page asked for, as the visitor has turned and zoomed it. Empty elsewhere. */
  private atCar: TurnedCar | null = null;
  /** The space that the panel takes, as the page says, and as the picture shows it while it follows. */
  private covered: { wanted: CoveredArea; shown: CoveredArea } = {
    wanted: NOTHING_COVERED,
    shown: NOTHING_COVERED,
  };
  /** Whether the visitor holds the canvas: while they drag, the picture follows them, and heavy work waits. */
  private holding = false;
  /** Where the mouse is over the canvas, in CSS pixels from its top left corner. Empty when it is elsewhere. */
  private mouse: { x: number; y: number } | null = null;
  /** The cursor that the canvas shows. */
  private hand: Hand = '';
  /** A cut in progress: how long it has faded, and whether the camera has been moved. Empty without one. */
  private veil: { elapsedMs: number; cut: boolean } | null = null;
  /**
   * The opening under way: its times, and the picture of the street that the camera leaves, with the space that the
   * panel took there. That is empty until the hall can be drawn: the opening waits for it. Empty without an opening.
   */
  private opening: {
    times: Opening;
    from: { shot: Shot; covered: CoveredArea } | null;
  } | null = null;
  /** How the camera moves: it flies, or it cuts with a short fade for a visitor who asked for less motion. */
  private moveStyle: 'fly' | 'cut' = 'fly';
  /** Ends the frames that follow one another while the camera flies, fades, or follows the panel. */
  private endFlying: (() => void) | null = null;
  /** The box of the car that each bay shows, in the scene, by the name of the bay. */
  private readonly boxes = new Map<string, Box3>();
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
  /**
   * The light wall behind each car, by the name of its bay, with the name of the car that it shows and the number of
   * pictures that still pass before its time counts.
   */
  private readonly walls = new Map<string, { wall: LightWall; text: string; waits: number }>();
  /** The light at a car: darker around it, and as bright on it as in the hall. */
  private readonly carLight = new CarLight(() =>
    [...this.walls].map(([anchor, { wall }]) => [anchor, wall] as const),
  );
  /** The accent light on the floor around each car, by the name of its bay. */
  private readonly accents = new Map<string, AccentLight>();
  /** The sign over the gate. Empty until its typeface has come. */
  private sign: FrontSign | null = null;
  /**
   * Whether the ?perf panel faded every light wall up or down. It holds until the next move. Empty: the walls
   * follow the visitor (section 2.4 of PLAN.md).
   */
  private wallsByHand: boolean | null = null;
  /** Ends the frames that follow one another while a colour glides or a wall fades. Empty while nothing does. */
  private endChanging: (() => void) | null = null;
  /** The time since the pictures of light were last made again while a light wall changed. */
  private sinceRelit = 0;
  /** Whether the pictures of light are being made again, one after another. */
  private relighting = false;
  /** The soft dark patch under each car. */
  private readonly shadows = new ContactShadows();
  /** The shadows of each car under its bay's spotlights and pendant. */
  private readonly lampShadows = new LampShadows();
  /** Holds the shader of the light walls from the start, so that none of them waits for it. */
  private readonly sampleWall = sampleWall();
  /** The folder of the car that casts the shadows in each bay, by the name of the bay. */
  private readonly shadowed = new Map<string, string>();
  /** The last work for each bay. The next waits for it, so that no file is fetched twice. */
  private readonly parking = new Map<string, Promise<void>>();
  /**
   * What the graphics card or the processor needs longer for than a fast screen shows a picture: it comes in pieces,
   * a few in each frame.
   */
  private readonly chores: Chores;
  /** The detailed models on their way, by the name of their bay, each with what gives it up. */
  private readonly coming = new Map<string, AbortController>();
  /**
   * So many frames still belong to a detailed model that is on its way: those until it has come, and the one that draws
   * it for the first time.
   */
  private loadingFor = 0;
  /** The files of detailed models that did not come. They wait for "Try again". */
  private readonly failed = new Set<string>();
  /** Whether the first picture can be drawn: the hall is on the graphics card, with the cars that stand in it. */
  private ready = false;
  /** A picture without light, which whatever mirrors takes until there is a real one. */
  private noLight: Light | null = null;
  /** The work that needed no file (doEarly). */
  private early: Promise<unknown>;
  /** The way there, once the hall has come with the cars that its first picture shows, and whether it is done. */
  private readying: Promise<void> | null = null;
  private sent = false;
  /** The bays whose light model has come, or does not come. */
  private readonly here = new Set<string>();
  /** The bays whose car still gets its shadows and its picture of light. */
  private readonly settling = new Set<string>();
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
  /** Ends the frames that follow one another while the visitor moves. Empty while everything stands still. */
  private endMoving: (() => void) | null = null;
  /** Ends the frames that only show how fast the level is. Empty while there is no need for them. */
  private endTrying: (() => void) | null = null;
  /** The pictures drawn so far, and those of them that showed the hall. Before it comes, the scene is empty. */
  private frames = 0;
  private hallFrames = 0;
  /** The moments of the loading that have come. */
  private readonly marked = new Set<keyof typeof MARKS>();
  /** How long the last frame took that did not follow a rest, in ms. */
  private lastFrameMs = 0;
  /** How many of the next frames still belong to the start of a move. */
  private firstFrames = 0;
  private readonly problems: string[] = [];
  /** What the hall lacks, and what the options looked for in vain. */
  private readonly missing = new Set<string>();
  private disposed = false;
  /** Where the wheels of a detailed model get the rims of other cars. Nothing comes once the page has closed. */
  private readonly rims: RimSupply = {
    fetch: async (file) => (this.disposed ? null : ((await this.fetchModel(file))?.root ?? null)),
    prepare: (rim) => this.getReady(rim, 'a rim'),
    changed: () => this.loop.invalidate(),
  };

  constructor(canvas: HTMLCanvasElement, parts: Partial<ShowroomParts> = {}) {
    this.canvas = canvas;
    this.touch = parts.touch ?? usesFinger();
    this.level = parts.quality ?? lower(parts.startOn ?? 'high', levelOf(this.touch));
    this.kit = createStageKit(this.level, this.touch);
    this.choosesLevel = !parts.quality && !parts.measure;
    this.stepDown = new StepDown(this.level, (level) => {
      const { width, height } = this.screen(NOTHING_COVERED);
      return pixelRatioFor(width, height, this.deviceRatio(), level) ** 2;
    });
    this.deviceRatio = parts.deviceRatio ?? (() => window.devicePixelRatio);
    this.loadModel = parts.loadModel ?? loadGlb;
    this.loadPicture = parts.loadPicture ?? readPicture;
    this.drawWall = parts.drawWall ?? drawWallPattern;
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
    this.loop = new FrameLoop(
      (elapsedMs, draws) => this.frame(elapsedMs, draws),
      parts.clock ?? browserClock,
    );
    this.chores = new Chores(() => this.loop.wake());
    this.early = this.beginEarly();
    if (this.meter) {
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
    this.stopWatchingCard = watchCard(
      canvas,
      () => this.lose(),
      () => this.comeBack(),
    );
    this.stopListening = listenToVisitor(canvas, {
      push: (by) => this.walk((walk) => walk.push(by)),
      step: (direction, held) => this.walk((walk) => walk.step(direction, held)),
      turning: () => this.standsAtCar() || this.rig === 'entrance',
      turn: (right, down) =>
        this.rig === 'entrance'
          ? this.dragAround(right, down)
          : this.turnCar(right * TURN_DEG.across, down * TURN_DEG.down, 'at once'),
      zoom: (by) => this.zoomCar(by, 'at once'),
      click: (x, y) => this.pick(x, y),
      hold: (holding) => {
        this.holding = holding;
        if (!holding) {
          this.stage?.walk.letGo();
        }
        this.showHand();
        // What waited for the visitor to let go goes on in the next frame.
        this.loop.wake();
      },
      over: (point) => {
        this.mouse = point;
        this.lookAround();
        this.showHand();
      },
    });
    this.hideState = exposeState(() => this.state());
  }

  /** It never fails: what could not be loaded is reported as a "problem", and the next call tries again. */
  async load(cars: readonly BayCar[], sizes: FileSizes = {}): Promise<void> {
    this.cars = cars;
    this.failed.clear();
    this.downloads.know(sizes);
    // The detailed models follow the visitor in every frame, and a hall that stands still has none.
    this.loop.wake();
    if (!this.levelAnnounced) {
      this.levelAnnounced = true;
      this.events.emit('quality', { level: this.level, reason: 'start' });
    }
    if (!this.stage && !this.fetching) {
      // Cars that came before had no hall to stand in.
      this.here.clear();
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
    // the visitor (followPlan).
    const shows = this.carsAt(this.place);
    const parking = this.nearestFirst(shows).map((car) => this.park(car));
    const first = Promise.all([this.hallCame, ...parking.map(({ came }) => came)]);
    const others = this.nearestFirst(cars).filter((car) => !shows.includes(car));
    parking.push(...others.map((car) => this.park(car, first)));
    await Promise.all([this.fetching, ...parking.map(({ shown }) => shown)]);
    await this.readying;
    await Promise.all(parking.map(({ done }) => done));
  }

  /**
   * The cars that have to stand in the hall before a picture shows this place for the first time, or a cut leads there.
   * On the street the gate is closed, and at a car the others are hardly in the picture.
   */
  private carsAt(place: Destination | null): readonly BayCar[] {
    if (place?.at === 'entrance' || this.opening) {
      return [];
    }
    return place?.at === 'car' || place?.at === 'configure'
      ? this.cars.filter(({ slug }) => slug === place.slug)
      : this.cars;
  }

  /** Whether these cars stand in the hall as they will stay: with their shadows and in the light of their bays. */
  private stand(cars: readonly BayCar[]): boolean {
    return cars.every(({ anchor }) => this.here.has(anchor) && !this.settling.has(anchor));
  }

  /**
   * Goes on with the first picture whenever something has come, or the visitor asks for another place. Once the cars
   * are there that it shows, everything goes to the graphics card, and then it can be drawn.
   */
  private goOnLoading(): void {
    const { stage } = this;
    if (!stage || this.ready || this.away || this.disposed) {
      return;
    }
    const cars = this.carsAt(this.place);
    if (!this.readying && cars.every(({ anchor }) => this.here.has(anchor))) {
      this.mark('files');
      this.readying = this.sendAll(stage);
    } else if (this.sent && this.stand(cars)) {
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
  private async sendAll(stage: Stage): Promise<void> {
    const done = await this.chores.add(this.everything(stage), 'always').catch((cause: unknown) => {
      this.flaw('the first picture', cause);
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
    const cars = this.opening ? this.cars : this.carsAt(this.place);
    this.downloads.waitFor([
      ...this.hallFiles,
      ...cars.map(({ assetFolder }) => farOf(assetFolder)),
    ]);
  }

  /** Tells the page when the visitor begins to wait for the picture that they asked for, and when it is there. */
  private tellWaiting(): void {
    const waits = !this.ready || (this.opening !== null && !this.opens()) || this.cutWaitsForCars;
    if (waits !== this.waited) {
      this.waited = waits;
      this.events.emit('waiting', waits);
    }
  }

  /** Without them the first pictures wait. */
  private beginEarly(): Promise<unknown> {
    return this.chores
      .add(this.doEarly(), 'always')
      .catch((cause: unknown) => this.flaw('the first shaders', cause));
  }

  /**
   * What needs no file, done while the files are on their way: the shaders that draw into pictures before the hall is
   * shown, for a car's shadows, for a light wall and for the pictures of light. Each would else be made when it is drawn
   * for the first time, one after another, while the page stands still.
   */
  private *doEarly(): Work {
    const { scene, camera, painter } = this;
    yield* painter.compile([this.lampShadows.sample, this.sampleWall.mesh], scene, camera);
    this.noLight?.dispose();
    this.noLight = painter.makeLight(new Scene(), new Vector3());
    // Whatever mirrors gets the shader now that it will have with a real picture of light.
    scene.environment ??= this.noLight.texture;
  }

  /** The hall and the cars, and the pictures that only the graphics card had, when it has dropped them. */
  private *everything(stage: Stage): Work {
    // The light models too that wait behind the detailed ones: they are shown when the visitor walks on.
    const showLightModels = (all: boolean) => {
      for (const { far, detailed } of this.parked.values()) {
        if (far) {
          far.root.visible = all || !detailed;
        }
      }
    };
    showLightModels(true);
    try {
      yield* this.painter.getReady(this.scene, this.scene, this.camera);
    } catch (cause) {
      // It is shown all the same, and its first picture waits.
      this.flaw('the first picture', cause);
    } finally {
      showLightModels(false);
    }
    for (const [anchor, { far, detailed }] of this.parked) {
      const bay = this.bayAt(anchor);
      const model = far ?? detailed;
      if (bay && model && !this.shadowed.has(anchor)) {
        this.shadowed.set(anchor, folderOf(model.file));
        yield* this.settleIn(anchor, bay);
      }
    }
    while (stage.light.lost) {
      yield* this.renewLight(stage);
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
    const sent = this.readying !== null;
    this.away = { level, sent, waitedMs: 0, endWaiting: this.loop.keepRunning(), over, tell };
    this.ready = false;
    this.readying = null;
    this.sent = false;
    this.arrived = false;
    this.steady = false;
    // The next picture is a first one again, and may hold the browser for a while.
    this.hallFrames = 0;
    for (const standing of this.walls.values()) {
      standing.waits = PICTURES_BEFORE_TIME_COUNTS;
    }
    // Whatever waits for the card is given up, and done anew once it is back.
    this.chores.stop();
    this.shadowed.clear();
    this.settling.clear();
    this.stage?.light.lose();
    this.painter.dispose();
    const again = level !== 'low' || !this.lostOnLow;
    this.lostOnLow ||= level === 'low';
    if (again) {
      this.report('context-lost', level);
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
    away.endWaiting();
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
    if (away.sent && this.stage) {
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
    this.report('context-gone', cause ? `${level}: ${cause}` : level);
  }

  /** The cars in the order of their way to the visitor. Each stands where it stands in the list. */
  private nearestFirst(cars: readonly BayCar[]): readonly BayCar[] {
    const place = this.place;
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
   * Flies to the place (section 2.4 of PLAN.md): around the car between two of its views, and along the hall
   * otherwise. From the street into the hall it plays the opening. The first place is shown at once. A cut, and every
   * other way to the street or from it, fades down and up again. Asked again for the place where it is, it goes back to
   * the view as it was before the visitor turned or zoomed it.
   */
  goTo(destination: Destination, how: 'fly' | 'cut' = this.moveStyle): void {
    const before = this.place;
    const first = !this.placed;
    this.placed = true;
    this.place = destination;
    this.arrived = false;
    this.wallsByHand = null;
    this.firstFrames = FIRST_FRAMES.count;
    this.events.emit('departed', destination);
    this.stopWalking();

    const stage = this.stage;
    const cutShort = this.endOpening();
    // While the picture fades down on the way to the street, the camera has not left yet.
    const outside = before?.at === 'entrance' && (!this.veil || this.veil.cut);
    if (outside && destination.at === 'hall' && how === 'fly') {
      this.open();
    } else {
      this.enter('travelling');
      if (first || !stage || !this.shot) {
        this.cutTo(destination);
      } else if (
        !this.course &&
        !this.veil &&
        !cutShort &&
        sameShot(this.shot, this.shotOf(destination, stage))
      ) {
        // Asked for the place where it stands, as it stands: there is nothing to fly, and nothing to fade.
        this.cutTo(destination);
      } else if (
        how === 'cut' ||
        cutShort ||
        destination.at === 'entrance' ||
        before?.at === 'entrance'
      ) {
        this.fade();
      } else {
        this.flyTo(destination, stage);
      }
    }
    this.lightWalls(false);
    this.followPlace();
  }

  /** The visitor may wait for other files now. */
  private followPlace(): void {
    this.countFiles();
    this.goOnLoading();
    this.tellWaiting();
    this.loop.invalidate();
  }

  /** The rest of the opening goes by behind a short fade: the camera stands in the hall, and every light wall lights up. */
  skipOpening(): void {
    if (!this.endOpening()) {
      return;
    }
    this.enter('travelling');
    if (this.ready) {
      this.fade();
    } else {
      this.cutTo(this.place);
    }
    this.lightWalls(false);
    this.followPlace();
  }

  walkBy(step: 1 | -1): void {
    this.walk((walk) => walk.step(step));
  }

  turnBy(right: number, up: number): void {
    this.turnCar(right, up, this.moveStyle === 'fly' ? 'glide' : 'at once');
  }

  zoomBy(notches: number): void {
    this.zoomCar(notches, this.moveStyle === 'fly' ? 'glide' : 'at once');
  }

  setMoveStyle(how: 'fly' | 'cut'): void {
    this.moveStyle = how;
    if (this.stage) {
      // A glide under way stops, and the camera goes on behind the fade.
      this.stage.walk.glides = how === 'fly';
    }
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

  /**
   * The picture follows the space that the page takes, so that the car stays in the middle of what is free, and
   * the lens of a car widens until the car fits there.
   */
  setCoveredArea(pixels: CoveredArea): void {
    this.covered.wanted = { ...pixels };
    // The picture glides there, and at a car the lens with it.
    this.endFlying ??= this.loop.keepRunning();
  }

  /** Fades every light wall up or down, for the ?perf panel, until the next move. Walls that come later follow. */
  setLightWalls(lit: boolean): void {
    this.wallsByHand = lit;
    this.lightWalls(false);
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
      this.giveUp([...this.coming.keys()]);
    }
    this.failed.clear();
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
    this.giveUp([...this.coming.keys()]);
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
    // The cars first, while they still stand in the hall: the hall would free only their shapes.
    for (const { far, detailed } of this.parked.values()) {
      for (const model of [far, detailed]) {
        model?.root.removeFromParent();
        if (model) this.freeCar(model);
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
    this.sign?.mesh.removeFromParent();
    this.sign?.dispose();
    this.sign = null;
    // The shadows too: they all share one shape, which the hall would free once for each of them.
    this.shadows.dispose();
    this.lampShadows.dispose();
    this.sampleWall.dispose();
    this.noLight?.dispose();
    this.stage?.light.dispose();
    this.stage?.hall.dispose();
    this.stage = null;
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
    const file = this.fetchModel(HALL_FILE);
    const named = this.hallFiles.filter((name) => name !== HALL_FILE && name !== LIGHT_TO_COME);
    const early = new Map(named.map((picture) => [picture, this.fetchPicture(picture)]));
    const model = await file;
    if (!model) {
      return null;
    }
    const hall = new Hall(model.root, (name) => this.reportMissing(name));
    const pictures = [hall.baked, hall.wallsLight].map((light) =>
      light ? folderOf(HALL_FILE) + light.picture : null,
    );
    if (named.length === 0) {
      this.hallFiles = [HALL_FILE, ...pictures.filter((picture) => picture !== null)];
      this.countFiles();
    }
    const [lamps, wallsLight] = await Promise.all(
      pictures.map((picture) =>
        picture && !this.disposed ? (early.get(picture) ?? this.fetchPicture(picture)) : null,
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
    hall.useLampShadows(this.lampShadows);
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
    const path = new HallPath(
      hall.camera,
      hall.bays.map((bay) => bay.side),
    );
    const walk = new HallWalk(path.last);
    walk.glides = this.moveStyle === 'fly';
    const { doors, last } = hall.camera;
    const middle = { at: doors.clone(), along: last.clone().sub(doors).setY(0).normalize() };
    // The hall lies on its own floor, whose light Blender baked with the rest: it mirrors nothing.
    const light = new LightPictures(
      hall,
      () => [...this.walls.values()],
      (shown, from) => this.painter.makeLight(shown, from),
    );
    const { at, quaternion } = hall.outside;
    const street = new StreetView(at, quaternion, hall.front, HALL_LENS);
    this.stage = { hall, path, walk, middle, street, light };
    this.scene.add(hall.root);
    this.useKit(this.kit);
    this.scene.environment = light.ofTheHall;
    this.scene.environmentIntensity = LIGHT_STRENGTH;

    if (this.place) {
      // The opening may wait for the hall already. It begins on the street.
      this.putCamera(this.opening ? { at: 'entrance' } : this.place);
    } else {
      walk.cutTo(this.hallPosition);
      this.walkedTo(walk.position);
    }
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
      this.flaw('the sign', cause);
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

  /**
   * Puts the light model of a car into its bay, and raises its light wall. A call for a bay waits for the one before
   * it, and then does what is left.
   *
   * @param after What comes first. Until then the car is not fetched.
   * @returns When the light model has come, when it is shown, or did not come, and when the wall is up as well.
   */
  private park(car: BayCar, after?: Promise<unknown>): Parking {
    let tellCame!: () => void;
    let tellShown!: () => void;
    const came = new Promise<void>((resolve) => (tellCame = resolve));
    const shown = new Promise<void>((resolve) => (tellShown = resolve));
    const before = this.parking.get(car.anchor) ?? Promise.resolve();
    const done = (after?.then(() => before) ?? before)
      .then(() => this.parkNow(car, tellCame, tellShown))
      .finally(() => {
        tellCame();
        tellShown();
      });
    this.parking.set(car.anchor, done);
    return { came, shown, done };
  }

  private async parkNow(car: BayCar, came: () => void, shown: () => void): Promise<void> {
    if (this.disposed) {
      return;
    }
    const far =
      this.parked.get(car.anchor)?.far?.file === farOf(car.assetFolder)
        ? null
        : await this.fetchCar(farOf(car.assetFolder));
    came();
    if (far) {
      // Dressed first, so that the graphics card compiles the shaders of the options that the visitor chose.
      this.dress(far, this.chosen.get(car.slug) ?? car.effects, atOnce);
      if (!this.readying) {
        void this.compile(far.root, far.file);
      }
    }
    // Only the hall knows where the bay is, and it may still be on its way.
    await this.fetching;
    if (far && this.readying) {
      // It comes later than the first picture, which nothing may hold.
      this.lend(far, car.anchor);
      await this.getReady(far.root, far.file);
    }
    const bay = this.bayAt(car.anchor);
    // The wall waits for its typeface, and the car does not wait for the wall.
    const wall = bay && this.stage ? this.raiseWall(car, this.stage.hall) : null;
    if (far) {
      this.put(far, car.anchor, bay);
    }
    this.here.add(car.anchor);
    this.goOnLoading();
    this.loop.invalidate();
    shown();
    // Asked again, after "Try again": a rim that did not come is fetched once more.
    this.parked.get(car.anchor)?.detailed?.wheels?.retry();
    await wall;
  }

  /**
   * Fetches the detailed models that the visitor needs now, gives up those that nobody needs any more, and frees those
   * that the visitor has left behind (planDetails). It runs in every frame, because what the visitor needs changes
   * with every move, and whether the hall is quiet with everything that ends.
   */
  private followPlan(): void {
    const stage = this.stage;
    const stop = stage && this.ready && !this.disposed ? this.stopNow(stage) : null;
    // Through the gate nobody sees them, and the opening waits for every light model.
    const outside = this.place?.at === 'entrance' || this.opening !== null;
    if (!stage || stop === null || (outside && !this.stand(this.cars))) {
      return;
    }
    const at = new Map(
      this.cars.flatMap((car): [number, BayCar][] => {
        const bay = stage.hall.bays.findIndex(({ anchor }) => anchor === car.anchor);
        return bay < 0 ? [] : [[bay + 1, car]];
      }),
    );
    const those = (which: (car: BayCar) => boolean) =>
      [...at].flatMap(([position, car]) => (which(car) ? [position] : []));
    const file = ({ anchor }: BayCar) => this.parked.get(anchor)?.detailed?.file;
    const wanted = (car: BayCar) => this.fileOf(car.assetFolder);
    const { fetch, cancel, free } = planDetails(
      stop,
      [...at.keys()],
      {
        there: those((car) => file(car) === wanted(car)),
        old: those((car) => file(car) !== undefined && file(car) !== wanted(car)),
        coming: those(({ anchor }) => this.coming.has(anchor)),
        failed: those((car) => this.failed.has(wanted(car))),
      },
      this.stands() && this.arrived && !this.endChanging && this.chores.waiting === 0,
    );
    this.giveUp(cancel.map((position) => at.get(position)!.anchor));
    for (const position of free) {
      this.leaveBehind(at.get(position)!.anchor);
    }
    for (const position of fetch) {
      void this.bring(at.get(position)!);
    }
  }

  /**
   * The position of the car that the visitor is at, heads for or comes near: at the doors and outside the first one.
   * Empty while they pass cars by.
   */
  private stopNow(stage: Stage): number | null {
    const { path, walk } = stage;
    if (this.endMoving) {
      const heading = Math.round(walk.heading);
      return Math.abs(heading - walk.position) > 1 ? null : Math.max(1, heading);
    }
    const position = this.place ? this.positionOf(this.place, stage) : this.hallPosition;
    return Math.min(Math.max(1, Math.round(position)), path.last);
  }

  /**
   * Fetches the detailed model of a car, gets it ready while the frames go on, and puts it into its bay, unless it is
   * given up on the way.
   */
  private async bring(car: BayCar): Promise<void> {
    const file = this.fileOf(car.assetFolder);
    const way = new AbortController();
    this.coming.set(car.anchor, way);
    const model = await this.fetchCar(file, way.signal);
    if (model && !way.signal.aborted) {
      // Dressed first, so that the graphics card compiles the shaders of the options that the visitor chose.
      this.dress(model, this.chosen.get(car.slug) ?? car.effects, atOnce);
      this.lend(model, car.anchor);
      await this.getReady(model.root, model.file, way.signal);
      // The rims of another car come with it, so that it does not change once it is shown.
      await model.wheels?.settled();
    }
    if (model) {
      this.put(model, car.anchor, way.signal.aborted ? null : this.bayAt(car.anchor));
    } else if (!way.signal.aborted) {
      this.failed.add(file);
    }
    if (this.coming.get(car.anchor) === way) {
      this.coming.delete(car.anchor);
    }
    // Its neighbours may come now.
    this.loop.wake();
  }

  /** Gives up the detailed models that are on their way to these bays. */
  private giveUp(bays: readonly string[]): void {
    for (const anchor of bays) {
      this.coming.get(anchor)?.abort();
      this.coming.delete(anchor);
    }
  }

  /** Frees the detailed model in a bay that the visitor has left behind. Its car shows its light model again. */
  private leaveBehind(anchor: string): void {
    const { far, detailed } = this.parked.get(anchor) ?? { far: null, detailed: null };
    if (!far || !detailed) {
      return;
    }
    far.root.visible = true;
    detailed.root.removeFromParent();
    this.freeCar(detailed);
    this.parked.set(anchor, { far, detailed: null });
    this.loop.invalidate();
  }

  /** The point of a bay. Empty before the hall is there, and once the page has closed. */
  private bayAt(anchor: string): Object3D | null {
    return this.stage && !this.disposed ? this.stage.hall.anchor(anchor) : null;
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
    const work = this.painter.compile(shapes, this.scene, this.camera);
    await this.chores
      .add(work, 'always')
      .catch((cause: unknown) => this.flaw(`the shaders of ${what}`, cause));
  }

  /**
   * Gets a model ready to be drawn without a stop, a piece in each frame. If that fails, it is shown all the same, and
   * its first picture waits.
   */
  private async getReady(model: Object3D, what: string, signal?: AbortSignal): Promise<void> {
    // While the graphics card is away, there is nothing to do: what stands in the hall is sent with the rest.
    if (!this.disposed && !this.away) {
      const work = this.painter.getReady(model, this.scene, this.camera);
      await this.chores
        .add(work, 'always', signal)
        .catch((cause: unknown) => this.flaw(`the first picture of ${what}`, cause));
    }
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
    const pattern = await this.drawWall(car.wallText, spec).catch((cause: unknown) => {
      this.flaw(`the light wall of ${car.slug}`, cause);
      return null;
    });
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
      this.carLight.place(car.anchor, wall);
      this.dressWall(wall, effects, atOnce);
      point.add(wall.mesh);
      this.walls.set(car.anchor, {
        wall,
        text: car.wallText,
        waits: PICTURES_BEFORE_TIME_COUNTS,
      });
      // A wall that comes late glows as the others do. That of the car the camera flies to opens when it arrives.
      if (this.wallGlows(car.anchor, false)) {
        wall.fade('up');
      }
    }
    // A new name is as wide as it is: it takes its place in the view where the camera stands, or flies to.
    this.placeNames('at once');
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
      this.freeCar(model);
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
        this.freeCar(other);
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
      // The accent light follows the model that is shown. Measured before the model stands in the bay, it has the
      // bay's directions.
      this.accentIn(anchor, bay, effects).fit(model.root);
    }
    // A child of the bay stands where the bay is, turned as the bay is turned.
    bay.add(model.root);
    if (model.root.visible) {
      bay.updateWorldMatrix(true, true);
      this.boxes.set(anchor, new Box3().setFromObject(model.root));
      // A car that the camera stands at gets a lens that fits it.
      this.reshow();
    }
    this.parked.set(anchor, now);
    // A model that comes to a bay that has its picture mirrors it at once. The first waits for the picture.
    this.lend(model, anchor);
    if (this.shadowed.get(anchor) !== folderOf(model.file) && !this.away) {
      this.shadowed.set(anchor, folderOf(model.file));
      this.settling.add(anchor);
      void this.chores.add(this.settleIn(anchor, bay), 'standing').then((done) => {
        // When the graphics card has gone, all of them are done anew.
        if (done) {
          this.settling.delete(anchor);
          this.goOnLoading();
        }
      });
    }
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
   * reported: the light model may lack wheels and parts of its own, because it is one shape.
   */
  private dress(model: CarModel, effects: readonly OptionEffect[], motion: Motion): void {
    for (const effect of effects) {
      const { targetKind, targetName } = effect;
      if (targetKind === 'wall' || targetName === 'Accent_Glow') {
        // They stand in the bay and not in the model: dressWall and dressAccent change them.
        continue;
      }
      const found = handlerFor(effect.action).apply(effect, model.targets, motion);
      if (!found && model.detailed) {
        const there = model.parts.has(targetKind, targetName);
        this.reportMissing(there ? settingOf(effect) : targetName, model.file);
      }
    }
    this.lightCar(model);
  }

  /**
   * Reports once what the hall lacks, however often somebody asks for it, and what an option looks for in vain, once
   * for each place. The rest still works.
   */
  private reportMissing(target: string, place = ''): void {
    const detail = place ? `${target} in ${place}` : target;
    if (!this.missing.has(detail)) {
      this.missing.add(detail);
      this.report('missing-target', detail);
    }
  }

  /** Changes the accent light around a car as the options of the car say. */
  private dressAccent(accent: AccentLight, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], accent };
    for (const effect of effects) {
      if (
        effect.targetName === 'Accent_Glow' &&
        !handlerFor(effect.action).apply(effect, targets, motion)
      ) {
        this.reportMissing(settingOf(effect), 'the hall');
      }
    }
  }

  /** Changes the light wall behind a car as the options of the car say. */
  private dressWall(wall: LightWall, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], wall };
    for (const effect of effects) {
      if (
        effect.targetKind === 'wall' &&
        !handlerFor(effect.action).apply(effect, targets, motion)
      ) {
        this.reportMissing(settingOf(effect), 'the hall');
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
    for (const standing of this.walls.values()) {
      if (standing.waits > 0) {
        standing.waits--;
      } else {
        standing.wall.advance(elapsedMs);
      }
    }
    this.lightByWalls();
    this.sinceRelit += elapsedMs;
    const still = !this.glides.moving && !this.wallsMoving();
    const every = this.kit.relightEveryMs;
    // While the camera flies, no picture of light is made: one takes longer than a frame on a fast screen, which
    // would then show a frame twice. The move makes them when it lands.
    const flies = this.course !== null || this.opening !== null;
    if (!flies && (still || (every !== null && this.sinceRelit >= every))) {
      this.relight();
    }
    if (still) {
      this.endChanging?.();
      this.endChanging = null;
    }
  }

  /** The light of each wall on the floor, the brick and the boards follows its colour, its look and its brightness. */
  private lightByWalls(): void {
    for (const [bay, { wall }] of this.walls) {
      this.stage?.hall.lightWall(wallPointOf(bay), wall.light, wall.radiance);
    }
  }

  /** Lights the cars, and the hall around them, for the place where the camera is (stage/car-light.ts). */
  private lightForThePlace(): void {
    for (const { far, detailed } of this.parked.values()) {
      for (const model of [far, detailed]) {
        if (model) {
          this.lightCar(model);
        }
      }
    }
    this.lightByWalls();
  }

  private lightCar({ root }: CarModel): void {
    root.traverse((part) => {
      for (const material of part instanceof Mesh ? [part.material].flat() : []) {
        if (material instanceof MeshStandardMaterial) {
          material.envMapIntensity = this.carLight.onCars;
          dimLamp(material, this.carLight.onLamps);
        }
      }
    });
  }

  /**
   * Makes the pictures of light again that show the light walls as they no longer are, one in every second piece of
   * work. While a wall still changes, that is only the two that the visitor sees: that of the bay in front of them and
   * that of the hall. Once everything has come to rest, it is all of them.
   */
  private relight(): void {
    this.sinceRelit = 0;
    if (this.stage && !this.relighting && !this.away) {
      this.relighting = true;
      void this.chores.add(this.renewLight(this.stage), 'standing');
    }
  }

  private *renewLight(stage: Stage): Work {
    const still = () => !this.glides.moving && !this.wallsMoving();
    try {
      do {
        const stop = this.stopNow(stage);
        const first = stop === null ? null : (stage.hall.bays.at(stop - 1)?.anchor ?? null);
        const all = still();
        for (const which of stage.light.outOfDate(first, all)) {
          stage.light.renew(which);
          this.scene.environment = stage.light.ofTheHall;
          for (const anchor of this.parked.keys()) {
            // A bay that has no picture yet mirrors that of the hall.
            if (anchor === which || !stage.light.ofBay(anchor)) {
              this.lendTo(anchor);
            }
          }
          this.loop.invalidate();
          yield;
          // The graphics card needs longer for one than a quick screen gives a frame. With one in each frame, what is
          // left to do would pile up, until a frame comes late.
          yield;
          if (all && !still()) {
            // A wall changes again. When it has come to rest, all of them are made anew.
            break;
          }
        }
        // The walls may have changed and come to rest meanwhile, also during a flight, for which this work waits. Then
        // it goes round once more, for the pictures that it had made before.
      } while (still() && stage.light.outOfDate(null, true).length > 0);
    } finally {
      this.relighting = false;
    }
  }

  /** The file of a car on the current level. */
  private fileOf(folder: string): string {
    return `${folder}/${this.kit.car}.glb`;
  }

  /** Fetches a model of a car and dresses it in the paint of the app. One that does not come is reported. */
  private async fetchCar(file: string, signal?: AbortSignal): Promise<CarModel | null> {
    const model = await this.fetchModel(file, signal);
    if (!model) {
      return null;
    }
    usePaint(model.root);
    const detailed = !model.file.endsWith('/far.glb');
    const parts = new PartIndex(model.root);
    // Measured before any rim of another car is put on.
    const wheels = detailed ? new WheelSlots(model.root, this.rims) : null;
    return {
      ...model,
      detailed,
      parts,
      wheels,
      targets: {
        materials: (name) => parts.materials(name),
        objects: (name) => parts.objects(name),
        wheels,
      },
    };
  }

  /** Gives back what a model of a car holds on the graphics card, with the rims it wears, and those still coming. */
  private freeCar(model: CarModel): void {
    model.wheels?.dispose();
    freeModel(model.root);
  }

  /** Fetches a model. One that does not come is reported, unless it was given up, and the answer is empty. */
  private async fetchModel(file: string, signal?: AbortSignal): Promise<Model | null> {
    try {
      const root = await this.loadModel(
        MODELS + file,
        (loaded, total) => this.downloads.count(file, loaded, total),
        signal,
      );
      return { file, root };
    } catch (cause) {
      if (!signal?.aborted) {
        this.report('model-failed', `${file}: ${cause}`);
      }
      return null;
    }
  }

  /** Fetches a picture below /models/, which the loading screen counts as it counts a model. */
  private async fetchPicture(file: string): Promise<Texture | null> {
    try {
      return await this.loadPicture(MODELS + file, (loaded, total) =>
        this.downloads.count(file, loaded, total),
      );
    } catch (cause) {
      this.report('model-failed', `${file}: ${cause}`);
      return null;
    }
  }

  /**
   * Lets a model mirror the picture of its bay, or that of the hall until the bay has one. A model shows both with the
   * same shader, so a new picture only needs to be bound.
   */
  private lend(model: CarModel, anchor: string): void {
    const light = this.stage?.light;
    model.root.traverse((part) => {
      if (!(part instanceof Mesh)) {
        return;
      }
      for (const material of [part.material].flat()) {
        if (material instanceof MeshStandardMaterial) {
          // Never the scene's own, which lights the steel, at a strength that a material cannot change.
          material.envMap = light?.ofBay(anchor) ?? light?.ofTheHall ?? null;
        }
      }
    });
    this.lightCar(model);
  }

  /** Lets both models in a bay mirror its new picture. */
  private lendTo(anchor: string): void {
    const { far, detailed } = this.parked.get(anchor) ?? { far: null, detailed: null };
    for (const model of [far, detailed]) {
      if (model) {
        this.lend(model, anchor);
      }
    }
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

  /**
   * The visitor arrives once the hall is ready to be drawn and the camera stands: not while the picture is still empty,
   * nor while it moves or fades.
   *
   * @param opened The opening that has just landed: the light walls then light up one after another, at its times.
   */
  private arriveWhenLoaded(opened: Opening | null = null): void {
    const moves = this.course ?? this.veil ?? this.opening;
    if (!this.ready || !this.place || this.arrived || this.disposed || moves) {
      return;
    }
    this.arrived = true;
    this.completed = false;
    this.enter(stateAt(this.place));
    this.lightWalls(true, opened);
    this.events.emit('arrived', this.place);
    this.tellTurned();
  }

  /** Tells the page once after each arrival that the picture looks as it will stay. */
  private tellComplete(): void {
    const { stage, place } = this;
    if (this.completed || !this.arrived || !stage || !place || this.endChanging) {
      return;
    }
    // Through the gate nobody sees a detail.
    const stop = place.at === 'entrance' ? null : this.stopNow(stage);
    const bay = stop === null ? undefined : stage.hall.bays[stop - 1];
    const car = bay && this.cars.find(({ anchor }) => anchor === bay.anchor);
    const file = car && this.fileOf(car.assetFolder);
    if (file && !this.failed.has(file) && this.parked.get(car.anchor)?.detailed?.file !== file) {
      return;
    }
    this.completed = true;
    this.events.emit('complete', place);
  }

  /** Changes the state of the camera rig, as far as the table of section 2.4 of PLAN.md allows. */
  private enter(next: RigState): void {
    if (next !== this.rig && mayFollow(this.rig, next)) {
      this.rig = next;
    }
  }

  /**
   * Lets the wheel, a drag or a key move the visitor: in the hall, once it is there, and while the canvas shows
   * it. Behind the other pages the canvas lies hidden, and the hall is still the engine's place.
   *
   * @returns Whether the walk took the move.
   */
  private walk(move: (walk: HallWalk) => void): boolean {
    if (!this.stage || this.rig !== 'hall' || !this.canvasSize) {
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

  /** Ends a glide through the hall where it is. */
  private stopWalking(): void {
    const walk = this.stage?.walk;
    walk?.cutTo(walk.position);
    this.endMoving?.();
    this.endMoving = null;
  }

  /** The visitor is at a hall position now: move the camera, and tell the dial if the place is new. */
  private walkedTo(position: number): void {
    const stop = Math.round(this.hallPosition);
    this.setNeedle(position);
    if (this.stage) {
      this.show(this.hallShot(position, this.stage));
    }
    // Halfway to the next stop the names set off for their places there.
    if (Math.round(position) !== stop) {
      this.placeNames('glide');
    }
  }

  /** Moves the needle of the dial. */
  private setNeedle(position: number): void {
    if (position !== this.hallPosition) {
      this.hallPosition = position;
      this.events.emit('hallPosition', position);
    }
  }

  /** Puts the camera at a place at once, and arrives there once the hall is loaded. */
  private cutTo(place: Destination | null): void {
    this.putCamera(place);
    this.arriveWhenLoaded();
  }

  /**
   * Puts the camera at a place at once, as a visitor finds it there. The gate is closed for
   * whoever stands on the street, and open for everybody inside. Before the hall is there, nobody knows where it ends:
   * the camera goes there when the hall comes.
   */
  private putCamera(place: Destination | null): void {
    this.course = null;
    this.around = null;
    this.atCar = carOf(place);
    const stage = this.stage;
    if (place?.at === 'hall') {
      stage?.walk.landAt(place.position);
      this.setNeedle(stage ? stage.walk.position : place.position);
    } else if (place && stage) {
      this.setNeedle(this.positionOf(place, stage));
    }
    if (stage) {
      stage.hall.gate.open = place?.at === 'entrance' ? 0 : 1;
      stage.street.settle();
      this.show(this.shotOf(place, stage));
    }
    this.carLight.cutTo(this.bayNameOf(place));
    this.lightForThePlace();
    this.placeNames('at once');
  }

  /**
   * The way in from the street. It begins once the hall can be drawn: until then the camera stays outside, before the
   * closed gate.
   */
  private open(): void {
    // Whoever is quick asks for it before the picture of the street has faded up.
    this.enter('entrance');
    this.enter('opening');
    this.opening = { times: new Opening(), from: null };
    this.events.emit('opening', 'waiting');
  }

  /**
   * Whether an opening plays, or can begin: the hall is there with every car, and the canvas shows it. Until then the
   * loop rests.
   */
  private opens(): boolean {
    return (
      this.opening !== null &&
      this.ready &&
      this.canvasSize !== null &&
      (this.opening.from !== null || this.stand(this.cars))
    );
  }

  /** @returns Whether an opening was under way. */
  private endOpening(): boolean {
    const opens = this.opening !== null;
    this.opening = null;
    if (opens) {
      // The picture did not follow the panel while the opening waited, and the loop may rest. Now it follows again.
      this.endFlying ??= this.loop.keepRunning();
      this.events.emit('opening', 'over');
    }
    return opens;
  }

  /** Moves the opening on: the gate, and the camera on its way through it. */
  private openOn(elapsedMs: number, stage: Stage): void {
    const opening = this.opening!;
    if (!opening.from) {
      // Seen anew: the canvas may have got another shape while the opening waited, as a phone that was turned.
      const shot = this.shotOf({ at: 'entrance' }, stage);
      opening.from = { shot, covered: { ...this.covered.shown } };
      this.needle = { from: this.hallPosition, to: this.positionOf(this.place!, stage) };
      this.events.emit('opening', 'playing');
    }
    const { times, from } = opening;
    times.advance(elapsedMs);
    stage.hall.gate.open = times.gate;
    this.setNeedle(MathUtils.lerp(this.needle.from, this.needle.to, times.glide));
    // The panel of the street has gone. The picture takes its place on the way, and does not hurry there.
    const { wanted } = this.covered;
    this.covered.shown = eachEdge(from.covered, wanted, (was, becomes) =>
      MathUtils.lerp(was, becomes, times.glide),
    );
    this.show(blendShots(from.shot, this.shotOf(this.place, stage), times.glide));
    if (times.landed) {
      this.endOpening();
      // While the walls are still dark, and the panel of the street no longer takes a part of the picture.
      this.placeNames('at once');
      this.landed(times);
    }
  }

  /** A cut: the picture fades down, the camera moves, and the picture fades up again. */
  private fade(): void {
    this.course = null;
    this.around = null;
    // A cut while the picture fades up after another fades down again from as bright as the picture is.
    this.veil = this.veil?.cut
      ? { elapsedMs: FADE_MS * (1 - this.brightness()), cut: false }
      : (this.veil ?? { elapsedMs: 0, cut: false });
    this.endFlying ??= this.loop.keepRunning();
  }

  /** How bright the picture is: during a cut it goes down to 0 and up again. */
  private brightness(): number {
    if (!this.veil) {
      return 1;
    }
    const share = this.veil.elapsedMs / FADE_MS;
    return share < 1 ? 1 - share : Math.min(1, share - 1);
  }

  /**
   * Starts the move to a place from where the camera is now: around the car when it is at the same car or on its
   * way around it, and along the hall otherwise. A move along the hall that is under way goes over into the new one.
   */
  private flyTo(place: Destination, stage: Stage): void {
    const car = carOf(place);
    const now = this.orbitNow(stage);
    const bay = car && this.bayOf(car.slug, stage);
    const end = this.shotOf(place, stage);
    // Both ways start at the picture shown now, whose lens may have widened on the way for a panel that came later.
    let course: Course;
    if (car && bay && now?.slug === car.slug) {
      const from = { ...now.orbit, lensDeg: this.shot!.lensDeg };
      const to = this.carOrbit(car, bay);
      this.around = { slug: car.slug, from, to };
      course = fly(aroundTheCar(bay.place, from, to), this.course);
    } else {
      this.around = null;
      course = fly(alongTheHall(this.shot!, end, stage.middle), this.course);
    }
    // At a car the lens arrives at the fit of the car as the panel is then, which may come after the move began.
    this.course =
      car && bay ? towardsLens(course, end.lensDeg, () => this.carOrbit(car, bay).lensDeg) : course;
    this.atCar = null;
    this.needle = { from: this.hallPosition, to: this.positionOf(place, stage) };
    this.carLight.headFor(this.bayNameOf(place));
    this.endFlying ??= this.loop.keepRunning();
    this.placeNames('glide');
  }

  /** The view of a car where the camera is now, as numbers: at the car, or on its way around it. */
  private orbitNow(stage: Stage): { slug: string; orbit: Orbit } | null {
    if (this.around && this.course) {
      const { slug, from, to } = this.around;
      return { slug, orbit: blendOrbits(from, to, this.course.progress) };
    }
    const bay = this.atCar && this.bayOf(this.atCar.slug, stage);
    return this.atCar && bay
      ? { slug: this.atCar.slug, orbit: this.carOrbit(this.atCar, bay) }
      : null;
  }

  /** A view of a car, as the visitor turned and zoomed it, with a lens that fits. */
  private carOrbit(car: TurnedCar, bay: Bay): Orbit {
    return zoomed(this.fitted(car.view, car.orbit, bay), car.zoom);
  }

  /**
   * A view, as the visitor turned it, that shows what it is for: the whole car, for which the lens is widened, if need
   * be, until every corner of its box is in the free picture, or its wheels.
   */
  private fitted(view: CarView, orbit: Orbit, bay: Bay): Orbit {
    // As the panel is shown, which follows the page a little later: lens and picture glide together.
    const screen = this.screen(this.covered.shown);
    if (view.alongM > 0) {
      return closeTo(view, orbit, bay.place, freePicture(screen));
    }
    const box = this.boxes.get(bay.anchor);
    if (!box) {
      return orbit;
    }
    const needed = lensToFit(cornersOf(box), orbitShot(bay.place, orbit), freeAspect(screen));
    return { ...orbit, lensDeg: Math.max(orbit.lensDeg, needed) };
  }

  /** The shot of a place: outside, at a hall position, or at a view of a car with a lens that fits the car. */
  private shotOf(place: Destination | null, stage: Stage): Shot {
    if (place?.at === 'entrance') {
      return stage.street.shot(this.screen(this.covered.shown));
    }
    const car = carOf(place);
    const bay = car && this.bayOf(car.slug, stage);
    if (car && bay) {
      return orbitShot(bay.place, this.carOrbit(car, bay));
    }
    const position = place?.at === 'hall' ? stage.path.clamp(place.position) : this.hallPosition;
    return this.hallShot(position, stage);
  }

  private hallShot(position: number, { path }: Stage): Shot {
    const pose = path.poseAt(position);
    return looking(pose.at, pose.quaternion, this.hallLens());
  }

  /** The lens of the hall: 38° high, and wider where that would see less than 45° across. */
  private hallLens(): number {
    const { width, height } = this.screen(NOTHING_COVERED);
    const across = Math.tan(MathUtils.degToRad(LEAST_ACROSS_DEG) / 2);
    return Math.max(HALL_LENS, 2 * MathUtils.radToDeg(Math.atan((across * height) / width)));
  }

  /** Where a place is on the dial: outside 0, a car at the position of its bay. */
  private positionOf(place: Destination, { hall, path }: Stage): number {
    if (place.at === 'entrance') {
      return 0;
    }
    if (place.at === 'hall') {
      return path.clamp(place.position);
    }
    const anchor = this.bayNameOf(place);
    const index = hall.bays.findIndex((bay) => bay.anchor === anchor);
    return index < 0 ? this.hallPosition : index + 1;
  }

  /** The name of the bay in front of a visitor who is at a car. Empty everywhere else, and for a car that is not here. */
  private bayNameOf(place: Destination | null): string | null {
    const slug = place?.at === 'car' || place?.at === 'configure' ? place.slug : null;
    return this.cars.find((car) => car.slug === slug)?.anchor ?? null;
  }

  /** The bay of a car and where its car stands. Empty when the car or its points are not in the hall. */
  private bayOf(slug: string, { hall }: Stage): Bay | null {
    const car = this.cars.find((asked) => asked.slug === slug);
    // Each bay has its light wall, by the names of section 3.3 of PLAN.md: Bay_01 and Wall_Bay_01.
    const bay = car && hall.anchor(car.anchor);
    const wall = car && hall.anchor(wallPointOf(car.anchor));
    return car && bay && wall ? { anchor: car.anchor, place: carPlace(bay, wall) } : null;
  }

  /** Points the camera. Its lens follows when the picture is drawn, which knows the size of the canvas. */
  private show(shot: Shot): void {
    this.shot = shot;
    this.camera.position.copy(shot.at);
    this.camera.quaternion.copy(quaternionOf(shot));
  }

  /**
   * Shows again where the camera stands, after the canvas or the panel changed, with a lens that fits: at a car and on
   * the street. In the hall the lens follows the shape of the canvas alone.
   */
  private reshow(): void {
    if (this.course || this.opening || (this.veil && !this.veil.cut)) {
      return;
    }
    const bay = this.atCar && this.stage ? this.bayOf(this.atCar.slug, this.stage) : null;
    if (this.atCar && bay) {
      this.show(orbitShot(bay.place, this.carOrbit(this.atCar, bay)));
      this.loop.invalidate();
    } else if (this.place?.at === 'entrance' && this.stage) {
      this.show(this.shotOf(this.place, this.stage));
      this.loop.invalidate();
    } else if (!this.atCar && this.shot) {
      this.show({ ...this.shot, lensDeg: this.hallLens() });
    }
    this.placeNames('at once');
  }

  /**
   * Places the name on every light wall. Where the picture shows only part of a wall, as on an upright phone, the
   * name fits what it shows of the wall (name-place.ts). At a view of a car that is the name on the car's own wall,
   * in the view as the database stores it, so the name stays where it is while the visitor turns the car or zooms.
   * In the hall it is every name, in the picture of the stop where the visitor stands or goes.
   */
  private placeNames(how: 'glide' | 'at once'): void {
    const fitIn = this.stage ? this.namePictures(this.stage) : () => null;
    const free = freeAspect(this.screen(this.covered.shown));
    for (const [anchor, { wall }] of this.walls) {
      const shot = fitIn(anchor);
      wall.placeName(shot ? placeName(wall.named(), shot, free) : AS_DRAWN, how);
    }
    if (this.wallsMoving()) {
      this.keepChanging();
    }
  }

  /** The picture that the name on the wall of a bay fits, by the bay's anchor. Empty where it stands as drawn. */
  private namePictures(stage: Stage): (anchor: string) => Shot | null {
    const place = this.place;
    if (place?.at === 'car' || place?.at === 'configure') {
      const bay = this.bayOf(place.slug, stage);
      const { view } = place;
      const shot = bay ? orbitShot(bay.place, this.fitted(view, orbitOf(view), bay)) : null;
      return (anchor) => (anchor === bay?.anchor ? shot : null);
    }
    // From the street the walls lie far inside, behind the doors, and the edges of the picture cut no name.
    if (place?.at === 'entrance') {
      return () => null;
    }
    // While the visitor walks, the stop nearest the camera.
    const stop =
      place && !this.endMoving ? stage.path.clamp(place.position) : Math.round(stage.walk.position);
    const shot = this.hallShot(stop, stage);
    return () => shot;
  }

  /**
   * How much of the name on a wall the last picture showed, from 0 to 1: of points spread over the box of its letters,
   * the share that lies where no panel covers the canvas. Empty before the camera has a place.
   */
  private nameSeen(wall: LightWall): number | null {
    if (!this.shot || !this.canvasSize) {
      return null;
    }
    const { matrixWorld, widthM, heightM, name } = wall.named();
    const { scale, offsetM } = wall.name;
    const free = freeInPicture(this.screen(this.covered.shown));
    this.camera.updateMatrixWorld();
    const ACROSS = 20;
    const UP_THE_LETTERS = 4;
    let seen = 0;
    for (let i = 0; i <= ACROSS; i++) {
      for (let j = 0; j <= UP_THE_LETTERS; j++) {
        const point = new Vector3(
          offsetM + (i / ACROSS - 0.5) * name.widthShare * widthM * scale,
          heightM * (1 - NAME_MIDDLE) +
            (j / UP_THE_LETTERS - 0.5) * name.heightShare * heightM * scale,
          0,
        ).applyMatrix4(matrixWorld);
        const ahead = point.clone().applyMatrix4(this.camera.matrixWorldInverse).z < 0;
        const { x, y } = point.project(this.camera);
        if (ahead && x >= -1 && x <= free.right && y >= free.bottom && y <= free.top) {
          seen++;
        }
      }
    }
    return Math.round((seen / ((ACROSS + 1) * (UP_THE_LETTERS + 1))) * 1000) / 1000;
  }

  /** The part of the canvas that the picture keeps free of the car now, in whole pixels. */
  private coveredAsShown(): CoveredArea {
    const now = coveredPart(this.screen(this.covered.shown));
    return eachEdge(now, now, Math.round);
  }

  /** The canvas, and the space that the page takes on it. Before its size is known, a canvas of 16:9. */
  private screen(covered: CoveredArea): Screen {
    return {
      width: this.canvasSize?.width ?? 1280,
      height: this.canvasSize?.height ?? 720,
      covered,
    };
  }

  /** Whether the camera stands at a car, on its page or in the configurator: then a drag turns the car. */
  private standsAtCar(): boolean {
    return this.rig === 'at-car' || this.rig === 'configuring';
  }

  /** The car that a visitor can turn, where the camera stands at one. */
  private turnable(): { car: TurnedCar; bay: Bay } | null {
    const car = this.standsAtCar() ? this.atCar : null;
    const bay = car && this.stage ? this.bayOf(car.slug, this.stage) : null;
    return car && bay ? { car, bay } : null;
  }

  /**
   * Turns the camera around the car where it stands, so that the car turns with the finger: the camera goes to its
   * left when the finger goes right, as in a map, and higher when the finger goes down. All in degrees.
   */
  private turnCar(right: number, up: number, how: 'at once' | 'glide'): void {
    const at = this.turnable();
    if (at) {
      // Always the same way round, as seen from above, wherever the camera is.
      at.car.turn(-noseToTheRight(at.bay.place) * right, up, how);
      this.showTurned(how);
    }
  }

  /** Zooms at a car: from the lens of the view down to 20° (section 2.4 of PLAN.md). */
  private zoomCar(notches: number, how: 'at once' | 'glide'): void {
    const at = this.turnable();
    if (at) {
      at.car.zoomIn(notches / ZOOM_NOTCHES, how);
      this.showTurned(how);
    }
  }

  /** Shows the car as the visitor has turned it, now or in the next frames, and tells the page. */
  private showTurned(how: 'at once' | 'glide'): void {
    if (how === 'glide') {
      this.endFlying ??= this.loop.keepRunning();
    } else {
      this.reshowCar();
    }
    this.tellTurned();
  }

  /** Points the camera at the car where it stands, as the visitor has turned it. */
  private reshowCar(): void {
    const at = this.turnable();
    if (at) {
      this.show(orbitShot(at.bay.place, this.carOrbit(at.car, at.bay)));
      this.loop.invalidate();
    }
  }

  /** Tells the page from where the car is seen, or will be when a glide ends. */
  private tellTurned(): void {
    const at = this.turnable();
    if (at) {
      const { goal, byHand } = at.car;
      const ends = at.car.ends(noseToTheRight(at.bay.place));
      this.events.emit('turned', { ...goal, byHand, ends });
    }
  }

  /** On the street the camera goes a little with the mouse, unless the visitor asked for less motion. */
  private lookAround(): void {
    const { mouse, canvasSize, stage } = this;
    if (this.rig !== 'entrance' || this.moveStyle === 'cut' || !mouse || !canvasSize || !stage) {
      return;
    }
    stage.street.lookFrom(
      (mouse.x / canvasSize.width) * 2 - 1,
      1 - (mouse.y / canvasSize.height) * 2,
    );
    this.endFlying ??= this.loop.keepRunning();
  }

  /**
   * On the street a finger moves the picture with it, so the camera goes the other way, and higher when the finger goes
   * down, as in the configurator. A mouse needs no drag: the camera goes with it.
   */
  private dragAround(right: number, down: number): void {
    if (this.stage && !this.mouse && this.moveStyle === 'fly') {
      this.stage.street.lookBy(-2 * right, 2 * down);
      this.endFlying ??= this.loop.keepRunning();
    }
  }

  /**
   * A click on a car or its light wall, or on the gate from the street: the engine reports it, and the page decides
   * where to go.
   */
  private pick(x: number, y: number): void {
    const slug = this.carAt(x, y);
    if (slug) {
      this.events.emit('clicked', { thing: 'car', slug });
    } else if (this.onGate(x, y)) {
      this.events.emit('clicked', { thing: 'doors' });
    }
  }

  /** Whether a point of the canvas shows the closed gate, for a visitor who stands on the street. */
  private onGate(x: number, y: number): boolean {
    const gate = this.rig === 'entrance' ? this.stage?.hall.gate : null;
    return !!gate && !!this.rayAt(x, y)?.ray.intersectsBox(gate.box);
  }

  /** From the camera through a point of the canvas, as the camera drew the last picture. */
  private rayAt(x: number, y: number): Raycaster | null {
    if (!this.canvasSize) {
      return null;
    }
    const { width, height } = this.canvasSize;
    const caster = new Raycaster();
    // The point on the canvas, from -1 to 1 across and up.
    caster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    return caster;
  }

  /**
   * The car at a point of the canvas, as the last picture showed it, in the hall and while the camera stands at a
   * car. In the hall the light wall with its name belongs to it; from a car the walls of the others are dark. Empty
   * where there is none, and in the configurator and on the way, where a click picks no car.
   */
  private carAt(x: number, y: number): string | null {
    const caster = this.rig === 'hall' || this.rig === 'at-car' ? this.rayAt(x, y) : null;
    if (!caster) {
      return null;
    }
    const { ray } = caster;
    let nearest: { slug: string; distance: number } | null = null;
    for (const car of this.cars) {
      const box = this.boxes.get(car.anchor);
      const wall = this.rig === 'hall' ? this.walls.get(car.anchor)?.wall.mesh : null;
      const distance = Math.min(
        (box && ray.intersectBox(box, new Vector3())?.distanceTo(ray.origin)) ?? Infinity,
        (wall && caster.intersectObject(wall)[0]?.distance) ?? Infinity,
      );
      if (distance < (nearest?.distance ?? Infinity)) {
        nearest = { slug: car.slug, distance };
      }
    }
    return nearest?.slug ?? null;
  }

  /** Shows what the mouse can do where it is. */
  private showHand(): void {
    const hand = this.handNow();
    if (hand !== this.hand) {
      this.hand = hand;
      this.canvas.style.cursor = hand;
    }
  }

  /**
   * The hand is open where a drag walks along the hall or turns the car, and closed while it does. It points at what a
   * click opens: at a car or its light wall, but not at the car where the camera stands, and from the street at the
   * gate. Everywhere else there is only the arrow.
   */
  private handNow(): Hand {
    const drags = this.rig === 'hall' || this.standsAtCar();
    if (drags && this.holding) {
      return 'grabbing';
    }
    const car = this.mouse && this.carAt(this.mouse.x, this.mouse.y);
    const gate = this.mouse && this.onGate(this.mouse.x, this.mouse.y);
    if (gate || (car && car !== this.atCar?.slug)) {
      return 'pointer';
    }
    return drags ? 'grab' : '';
  }

  /**
   * Fades the light walls by the rule of section 2.4 of PLAN.md: in the hall all of them glow; when the camera
   * leaves for a car, the walls of the others fade down, and the car's own opens as the camera arrives. For whoever
   * stands on the street they are dark, until the opening has landed.
   *
   * @param arriving Whether the camera arrives at its place now.
   * @param opened The opening that has just landed: the walls light up one after another, at its times.
   */
  private lightWalls(arriving: boolean, opened: Opening | null = null): void {
    const bays = this.stage?.hall.bays ?? [];
    for (const [anchor, { wall }] of this.walls) {
      const glows = this.wallGlows(anchor, arriving);
      if (glows !== null) {
        const fromTheDoors = bays.findIndex((bay) => bay.anchor === anchor);
        wall.fade(glows ? 'up' : 'down', opened?.untilWall(fromTheDoors) ?? 0);
      }
    }
    this.keepChanging();
  }

  /** Whether a bay's light wall glows now. Empty for the car's own wall while the camera is on its way to it. */
  private wallGlows(anchor: string, arriving: boolean): boolean | null {
    if (this.wallsByHand !== null) {
      return this.wallsByHand;
    }
    const place = this.place;
    if (place?.at === 'entrance' || this.opening) {
      return false;
    }
    if (place?.at !== 'car' && place?.at !== 'configure') {
      return true;
    }
    return anchor !== this.bayNameOf(place) ? false : arriving || this.arrived ? true : null;
  }

  /** Moves the camera on: a move, a cut, the opening, a look around, and the picture that follows the panel. */
  private flyOn(elapsedMs: number): void {
    const stage = this.stage;
    const veil = this.veil;
    if (veil) {
      veil.elapsedMs += elapsedMs;
      if (!veil.cut && veil.elapsedMs >= FADE_MS) {
        if (this.cutWaitsForCars) {
          veil.elapsedMs = FADE_MS;
        } else {
          // Now that the picture is dark, the camera moves, and the picture leaves the panels their place.
          veil.cut = true;
          this.covered.shown = { ...this.covered.wanted };
          this.putCamera(this.place);
        }
      }
      if (veil.elapsedMs >= 2 * FADE_MS) {
        this.veil = null;
        this.arriveWhenLoaded();
      }
    }
    const course = this.course;
    if (course) {
      course.advance(elapsedMs);
      this.show(course.shot);
      this.setNeedle(MathUtils.lerp(this.needle.from, this.needle.to, course.progress));
      if (this.carLight.changes) {
        this.carLight.advance(course.progress);
        this.lightForThePlace();
      }
      if (course.leftMs <= OPEN_BEFORE_ARRIVAL_MS) {
        this.lightWalls(true);
      }
      if (course.done) {
        this.landed();
      }
    }
    if (stage && this.opens() && this.hallFrames >= PICTURES_BEFORE_TIME_COUNTS) {
      this.openOn(elapsedMs, stage);
    }
    const turns = !this.course && !this.veil && !!this.atCar?.advance(elapsedMs);
    if (turns) {
      this.reshowCar();
    }
    const looks = this.rig === 'entrance' && !!stage?.street.advance(elapsedMs);
    if (looks) {
      this.reshow();
    }
    const following = this.followPanel(elapsedMs);
    if (!this.course && !this.veil && !this.opens() && !turns && !looks && !following) {
      this.endFlying?.();
      this.endFlying = null;
    }
  }

  /**
   * The move has ended, and the camera stands at its place.
   *
   * @param opened The opening, when that was the move.
   */
  private landed(opened: Opening | null = null): void {
    this.course = null;
    this.around = null;
    this.atCar = carOf(this.place);
    if (this.place?.at === 'hall') {
      this.stage?.walk.cutTo(this.place.position);
    }
    this.setNeedle(this.needle.to);
    // The light walls may have changed on the way, while no picture of light was made.
    if (!this.glides.moving && !this.wallsMoving()) {
      this.relight();
    }
    this.arriveWhenLoaded(opened);
  }

  /**
   * Lets the picture follow the space that the page takes, a little more with every frame.
   *
   * @returns Whether it still has a part of that way before it, and goes it by itself.
   */
  private followPanel(elapsedMs: number): boolean {
    const { wanted, shown } = this.covered;
    if (isSameArea(shown, wanted)) {
      return false;
    }
    // A cut moves nothing that the visitor sees: the picture waits for the dark, and then stands in its place. The
    // opening takes the picture there itself.
    if (this.opening || (this.veil && !this.veil.cut)) {
      return false;
    }
    // The first frame after a rest takes no time, and moves nothing: the glide is still on its way.
    const share = 1 - Math.exp(-elapsedMs / COVER_MS);
    this.covered.shown = eachEdge(shown, wanted, (from, to) =>
      Math.abs(to - from) < COVER_NEAR_PX ? to : MathUtils.lerp(from, to, share),
    );
    // At a car the lens follows, so that the car always fits what the panel leaves free.
    this.reshow();
    if (this.course) {
      // On the way the name of the car's wall glides to its place in the free picture as it is now.
      this.placeNames('glide');
    }
    return !isSameArea(this.covered.shown, wanted);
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
    const movesMs = this.stepOf(elapsedMs);
    const works = this.chores.waiting > 0;
    // First, so that work for a camera that stands begins after the picture where it came to rest. Behind the loading
    // screen nobody sees the camera move, and the work for the first picture waits for nothing.
    this.chores.go(this.ready ? PIECES.shown : PIECES.loading, !this.ready || this.stands());
    // Behind the loading screen nothing is drawn: a picture would hold the browser until the graphics card has
    // everything. And nothing fades that nobody sees.
    const hidden = this.stage !== null && !this.ready;
    if (this.endChanging && !hidden) {
      this.change(movesMs);
    }
    const walk = this.stage?.walk;
    if (walk && this.endMoving) {
      if (walk.advance(movesMs, this.holding)) {
        this.walkedTo(walk.position);
      }
      const jump = walk.jump;
      if (jump !== null) {
        // For a visitor who asked for less motion: the camera goes there behind a short fade, which puts it at
        // the place once the picture is dark.
        this.place = { at: 'hall', position: jump };
        if (!this.veil || this.veil.cut) {
          this.fade();
        }
      }
      if (!walk.moving) {
        // The visitor stands still: the hall rests, and this is the place where they are now.
        this.endMoving();
        this.endMoving = null;
        this.place = { at: 'hall', position: walk.position };
      }
    }
    if (this.opens()) {
      this.endFlying ??= this.loop.keepRunning();
    }
    if (this.endFlying) {
      this.flyOn(movesMs);
    }
    this.followPlan();
    this.tellComplete();
    if (!draws || hidden) {
      return;
    }
    this.draw();
    this.tellWaiting();
    this.steady = !works && this.isQuiet();
    this.tryLevel();
    // The first picture may take long: the visitor arrives when it is there.
    this.arriveWhenLoaded();
    // The camera may have come to a place where the mouse can do something else, or have moved a car under it.
    this.showHand();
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
    this.loadingFor = this.coming.size > 0 ? 2 : Math.max(0, this.loadingFor - 1);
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
      this.rig === 'entrance' &&
      this.arrived &&
      this.isQuiet();
    if (tries) {
      this.endTrying ??= this.loop.keepRunning();
    } else {
      this.endTrying?.();
      this.endTrying = null;
    }
  }

  /** Whether nothing is on its way, and nothing waits: then a frame takes only what its picture costs. */
  private isQuiet(): boolean {
    return this.chores.waiting === 0 && this.coming.size === 0 && this.stand(this.cars);
  }

  /** How far a frame that took so long moves things on, in ms: a late one less far, so that nothing jumps. */
  private stepOf(elapsedMs: number): number {
    // The first frame after a rest only starts the clock.
    if (elapsedMs === 0) {
      return 0;
    }
    const setsOff = this.firstFrames > 0;
    const mostMs = setsOff ? FIRST_FRAMES.ms : Math.max(LATE_FRAME_MS, this.lastFrameMs);
    this.firstFrames -= setsOff ? 1 : 0;
    this.lastFrameMs = elapsedMs;
    return Math.min(elapsedMs, mostMs);
  }

  /**
   * Whether the camera stands and the visitor does not hold the canvas: then no work can make a move stutter. In the
   * dark of a cut that waits for cars nobody sees one.
   */
  private stands(): boolean {
    const dark = this.cutWaitsForCars && this.veil!.elapsedMs >= FADE_MS;
    return (!this.endFlying || dark) && !this.endMoving && !this.holding;
  }

  /** Whether a cut leads to a place whose cars are not there yet. It fades the picture down, and waits in the dark. */
  private get cutWaitsForCars(): boolean {
    return this.veil !== null && !this.veil.cut && !this.stand(this.carsAt(this.place));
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
      // At a car the lens fits the new size.
      this.reshow();
    }
    applyLens(this.camera, this.shot?.lensDeg ?? this.hallLens(), this.screen(this.covered.shown));
    this.painter.setExposure(this.exposure() * this.brightness());
    this.painter.paint(this.scene, this.camera);
    this.frames++;
    if (this.stage) {
      this.hallFrames++;
      this.mark('shown');
    }
  }

  /** How far the camera opens up where it stands. */
  private exposure(): number {
    const ofTheHall = this.stage?.hall.exposureFor(this.camera.position) ?? 1;
    return ofTheHall * this.carLight.exposure;
  }

  /** Marks a moment of the loading for whoever measures it, only the first time that it comes. */
  private mark(moment: keyof typeof MARKS): void {
    if (!this.marked.has(moment)) {
      this.marked.add(moment);
      performance.mark(MARKS[moment]);
    }
  }

  /** Something without which the picture still stands went wrong. Only the report hears of it. */
  private flaw(what: string, cause: unknown): void {
    this.report('flaw', `${what}: ${cause}`);
  }

  private report(kind: EngineEvents['problem']['kind'], detail: string): void {
    this.problems.push(`${kind}: ${detail}`);
    this.events.emit('problem', { kind, detail });
  }

  /**
   * What a car brings to its bay besides itself, worked out once, when its first model has come: the soft shadow under
   * it, the shadows of the bay's lamps, and the bay's picture of light, which every later car in the bay mirrors too.
   * The light model has the outline of the detailed one, so nothing is left to do when that one comes.
   */
  private *settleIn(anchor: string, bay: Object3D): Work {
    const { far, detailed } = this.parked.get(anchor) ?? { far: null, detailed: null };
    const root = (far ?? detailed)?.root;
    const stage = this.stage;
    if (!root || !stage) {
      return;
    }
    // One of the two is hidden while the other is shown, and a hidden car casts none.
    const { visible } = root;
    // The soft shadow is measured out of the bay, so that the model has the bay's directions. The shadows of the bay's
    // lamps fall from the model as it stands in its bay.
    root.visible = true;
    bay.remove(root);
    this.shadows.lay(bay, root);
    bay.add(root);
    root.visible = visible;
    this.loop.invalidate();
    yield;
    root.visible = true;
    bay.updateWorldMatrix(true, true);
    this.lampShadows.cast(
      root,
      bay,
      stage.hall.bayLamps(anchor),
      ({ scene, camera, width, height }) => this.painter.paintPicture(scene, camera, width, height),
    );
    root.visible = visible;
    this.loop.invalidate();
    yield;
    stage.light.addBay(anchor, bay);
    this.lendTo(anchor);
    this.loop.invalidate();
  }

  /** The model files in the picture: of each car the one that is shown. */
  private models(): string[] {
    const cars = [...this.parked.values()].flatMap(({ far, detailed }) => {
      const shown = detailed ?? far;
      const rims = shown?.wheels?.shown ?? OWN_RIMS;
      return shown ? [shown.file, ...(rims === OWN_RIMS ? [] : [rims])] : [];
    });
    return [...(this.stage ? [HALL_FILE] : []), ...cars].sort();
  }

  /** The colours that the options of each car give the materials of the model that its bay shows. */
  private colors(): Record<string, Record<string, string>> {
    const colors: Record<string, Record<string, string>> = {};
    for (const car of this.cars) {
      const { far, detailed } = this.parked.get(car.anchor) ?? { far: null, detailed: null };
      const shown = detailed ?? far;
      if (!shown) {
        continue;
      }
      const named: Record<string, string> = {};
      for (const { targetKind, targetName, action } of this.chosen.get(car.slug) ?? car.effects) {
        if (targetKind !== 'material' || action !== 'color') {
          continue;
        }
        const [material] = shown.targets.materials(targetName);
        const color = (material as { color?: unknown } | undefined)?.color;
        if (color instanceof Color) {
          named[targetName] = `#${color.getHexString()}`;
        }
      }
      colors[car.slug] = named;
    }
    return colors;
  }

  private state(): ShowroomState {
    return {
      place: this.place,
      arrived: this.arrived,
      hallPosition: this.hallPosition,
      rig: this.rig,
      eye: this.shot
        ? this.shot.at.toArray().map((value) => Math.round(value * 1000) / 1000)
        : null,
      gate: this.stage ? Math.round(this.stage.hall.gate.open * 100) / 100 : null,
      lens: Math.round((this.shot?.lensDeg ?? this.hallLens()) * 10) / 10,
      exposure: Math.round(this.exposure() * 1000) / 1000,
      covered: this.coveredAsShown(),
      quality: this.level,
      frames: this.frames,
      memory: this.painter.memory(),
      models: this.models(),
      waiting: this.coming.size + this.chores.waiting,
      colors: this.colors(),
      // By their bay: the walls go up in the order in which their names are drawn.
      walls: [...this.walls.entries()]
        .sort(([one], [other]) => one.localeCompare(other))
        .map(([bay, { wall, text }]) => ({
          bay,
          text,
          ...wall.drawn,
          open: Math.round(wall.open * 100) / 100,
          behind: Math.round(wall.behind * 100) / 100,
          color: `#${wall.color.getHexString()}`,
          // "+ 0" turns the -0 that rounding can give into 0.
          name: {
            scale: Math.round(wall.name.scale * 1000) / 1000,
            offsetM: Math.round(wall.name.offsetM * 1000) / 1000 + 0,
          },
          nameSeen: this.nameSeen(wall),
        })),
      problems: this.problems,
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

/** The folder of a file below /models/, for the files that lie next to it. */
function folderOf(file: string): string {
  return file.slice(0, file.lastIndexOf('/') + 1);
}
