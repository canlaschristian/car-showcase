import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { BayCar, CoveredArea, Destination, EngineEvents } from '../contract';
import { Emitter } from '../events';
import { FrameLoop } from '../render/frame-loop';
import { PICTURES_BEFORE_TIME_COUNTS } from '../render/pace';
import { Bays } from '../stage/bay';
import { Hall } from '../stage/hall';
import { LightDirector } from '../stage/light-director';
import { CarPlace } from './car-view';
import { Fade } from './fade';
import { alongTheHall, aroundTheCar, Course, fly, towardsShot } from './flight';
import { CarAt, Framing, HALL_LENS } from './framing';
import { HallPath } from './hall-path';
import { HallWalk } from './hall-walk';
import { applyLens } from './lens';
import { Opening } from './opening';
import { blendOrbits, Orbit, orbitOf, orbitShot } from './orbit';
import { mayFollow, RigState, standsAtCar, stateAt } from './rig';
import { blendShots, quaternionOf, Shot, UP } from './shot';
import { StreetView } from './street-view';
import { TurnedCar } from './turned-car';

/** The light wall of the car that the camera flies to opens this long before it arrives, in ms. */
const OPEN_BEFORE_ARRIVAL_MS = 300;
/** A drag across the whole canvas turns the camera this far around a car, and one over its whole height this far up. */
const TURN_DEG = { across: 180, down: 90 };
/** So many notches of the wheel zoom from the lens of a view to the narrowest. */
const ZOOM_NOTCHES = 10;

/** What the camera needs of the hall, once that is there. */
interface Stage {
  hall: Hall;
  path: HallPath;
  walk: HallWalk;
  /** A point in the middle of the hall at the height of the eye, and the direction into the hall. */
  middle: { at: Vector3; along: Vector3 };
  /** The camera outside, before the front. */
  street: StreetView;
}

/** The visitor walks through the hall (hall-walk.ts). */
interface Walking {
  kind: 'walking';
}

/** The camera flies to the place. */
interface Flying {
  kind: 'flying';
  course: Course;
  /** Around a car: its slug, and the views as numbers that the flight goes from and to. */
  around: { slug: string; from: Orbit; to: Orbit } | null;
}

/** The way in from the street. */
interface ComingIn {
  kind: 'opening';
  times: Opening;
  /**
   * The picture of the street that the camera leaves, with the space that the panel took there. Empty until the hall can
   * be drawn: the opening waits for it.
   */
  from: { shot: Shot; covered: CoveredArea } | null;
}

/** What the camera asks the rest of the engine for. */
export interface CameraHelp {
  /** Whether the first picture can be drawn. */
  isReady(): boolean;
  /** How many pictures have shown the hall. */
  pictures(): number;
  /** The visitor arrives at a place now. */
  arrived(): void;
  /** Frames follow one another from now on, until no part of the engine is busy any more. */
  run(): void;
}

/**
 * Moves the camera, and so says where the visitor is (docs/engine.md): it walks with them through the hall, flies
 * to a car and around it, plays the opening, and cuts from place to place behind a short fade.
 */
export class CameraDirector {
  /** With which lens it sees the hall and the cars. */
  readonly framing: Framing;
  private goal: Destination | null = null;
  private isThere = false;
  private position = 0;
  /** The first address is shown at once. */
  private state: RigState = 'entrance';
  /** Whether a first place was asked for: that one is shown at once, without a flight. */
  private placed = false;
  /** Empty until the hall is there. */
  private stage: Stage | null = null;
  /** What the camera shows. Empty until the hall is there. */
  private shot: Shot | null = null;
  /** What moves the camera. Empty while it stands: only one thing at a time does. */
  private move: Walking | Flying | ComingIn | null = null;
  /** The positions on the dial where a flight or the opening began and where it ends. The needle goes from one to the other. */
  private needle = { from: 0, to: 0 };
  /** The cut under way. It runs beside a move: the opening can begin while the picture still fades up. */
  private readonly fade = new Fade();
  /** At a car: the view that the page asked for, as the visitor has turned and zoomed it. Empty elsewhere. */
  private atCar: TurnedCar | null = null;
  /** Whether the visitor holds the canvas: while they drag, the picture follows them, and heavy work waits. */
  private held = false;
  /** How the camera moves: it flies, or it cuts with a short fade for a visitor who asked for less motion. */
  private style: 'fly' | 'cut' = 'fly';
  /** Whether the picture still moves by itself: the camera flies, fades, turns or looks around, or follows the panel. */
  private moving = false;
  private disposed = false;

  /** @param eye The camera as Three.js draws with it. */
  constructor(
    private readonly eye: PerspectiveCamera,
    private readonly bays: Bays,
    private readonly lights: LightDirector,
    private readonly events: Emitter<EngineEvents>,
    private readonly loop: FrameLoop,
    private readonly help: CameraHelp,
  ) {
    this.framing = new Framing(bays);
  }

  /** Where the visitor is, or is going. Empty until the page has asked for a place. */
  get place(): Destination | null {
    return this.goal;
  }

  /** Whether the visitor is there: the hall is drawn, and the camera stands. */
  get arrived(): boolean {
    return this.isThere;
  }

  /** Where the needle of the dial is: 0 at the doors, 1 before the first car. */
  get hallPosition(): number {
    return this.position;
  }

  /** The state of the camera rig (docs/engine.md). */
  get rig(): RigState {
    return this.state;
  }

  /** The car at which the camera stands. Empty everywhere else. */
  get carHere(): string | null {
    return this.atCar?.slug ?? null;
  }

  get holding(): boolean {
    return this.held;
  }

  /** Whether the way in from the street is under way, or waits for the hall. */
  get isOpening(): boolean {
    return this.move?.kind === 'opening';
  }

  /** Whether the camera is on its way through the picture: it flies, or comes in from the street. */
  get flies(): boolean {
    return this.isOpening || this.flight !== null;
  }

  /**
   * Whether the hall only passes by under a mouse at rest: on a walk until the visitor is almost there, and during a cut,
   * which can stay dark until the cars have come.
   */
  get passes(): boolean {
    return this.fade.runs || (this.walks && !!this.stage?.walk.passes);
  }

  /** Whether something moves the picture, so that it needs the next frame. */
  get busy(): boolean {
    return this.moving || this.walks;
  }

  /** Whether the visitor waits for cars: the opening for every one, and a cut in the dark for those of its place. */
  get waits(): boolean {
    return (this.isOpening && !this.opens) || this.cutWaitsForCars;
  }

  /** Whether the picture is dark, and stays so until the cars of the place have come to which a cut leads. */
  get waitsInTheDark(): boolean {
    return this.cutWaitsForCars && this.fade.isDark;
  }

  /**
   * Whether the camera stands and the visitor does not hold the canvas: then no work can make a move stutter. In the
   * dark of a cut that waits for cars nobody sees one.
   */
  get stands(): boolean {
    return (!this.moving || this.waitsInTheDark) && !this.walks && !this.held;
  }

  /** Whether a drag turns the picture: at a car, and on the street, where the visitor looks around. */
  get dragsTurn(): boolean {
    return standsAtCar(this.rig) || this.rig === 'entrance';
  }

  /**
   * The position of the car that the visitor is at, heads for or comes near: at the doors and outside the first one.
   * Empty while they pass cars by, and without a hall.
   */
  get nearStop(): number | null {
    const { stage } = this;
    if (!stage) {
      return null;
    }
    const { path, walk } = stage;
    if (this.walks) {
      const heading = Math.round(walk.heading);
      return Math.abs(heading - walk.position) > 1 ? null : Math.max(1, heading);
    }
    const position = this.place ? this.positionOf(this.place, stage) : this.hallPosition;
    return Math.min(Math.max(1, Math.round(position)), path.last);
  }

  /**
   * The cars that have to stand in the hall before a picture shows the place for the first time, or a cut leads there.
   * On the street the gate is closed, and at a car the others are hardly in the picture.
   */
  get carsHere(): readonly BayCar[] {
    const { place } = this;
    if (place?.at === 'entrance' || this.isOpening) {
      return [];
    }
    const { cars } = this.bays;
    return place?.at === 'car' || place?.at === 'configure'
      ? cars.filter(({ slug }) => slug === place.slug)
      : cars;
  }

  /** Where the camera stands. Empty until the hall is there. */
  get standsAt(): Vector3 | null {
    return this.shot?.at ?? null;
  }

  /** The lens of the free part of the picture, in degrees. */
  get lensDeg(): number {
    return this.shot?.lensDeg ?? this.framing.hallLens;
  }

  /** How bright the picture is. A cut makes it dark for a moment. */
  get brightness(): number {
    return this.fade.brightness;
  }

  /** The hall is there: the camera takes its place in it. */
  useHall(hall: Hall): void {
    const path = new HallPath(
      hall.camera,
      hall.bays.map((bay) => bay.side),
    );
    const walk = new HallWalk(path.last);
    walk.glides = this.style === 'fly';
    const { doors, last } = hall.camera;
    const middle = { at: doors.clone(), along: last.clone().sub(doors).setY(0).normalize() };
    const { at, quaternion } = hall.outside;
    const street = new StreetView(at, quaternion, hall.front, HALL_LENS);
    this.stage = { hall, path, walk, middle, street };
    if (this.place) {
      // The opening may wait for the hall already. It begins on the street.
      this.putCamera(this.isOpening ? { at: 'entrance' } : this.place);
    } else {
      walk.cutTo(this.hallPosition);
      this.walkedTo(walk.position);
    }
  }

  /**
   * Flies to the place (docs/engine.md): around the car between two of its views, and along the hall
   * otherwise. From the street into the hall it plays the opening. The first place is shown at once. A cut, and every
   * other way to the street or from it, fades down and up again. Asked again for the place where it is, it goes back to
   * the view as it was before the visitor turned or zoomed it.
   */
  goTo(destination: Destination, how: 'fly' | 'cut' = this.style): void {
    const before = this.place;
    const first = !this.placed;
    this.placed = true;
    this.goal = destination;
    this.isThere = false;
    this.lights.followVisitor();
    this.events.emit('departed', destination);
    this.stopWalking();

    const { stage } = this;
    const cutShort = this.endOpening();
    // While the picture fades down on the way to the street, the camera has not left yet.
    const outside = before?.at === 'entrance' && !this.fade.isDown;
    if (outside && destination.at === 'hall' && how === 'fly') {
      this.open();
    } else {
      this.enter('travelling');
      if (first || !stage || !this.shot) {
        this.cutTo(destination);
      } else if (
        !this.flight &&
        !this.fade.runs &&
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
        this.cut();
      } else {
        this.flyTo(destination, stage);
      }
    }
    this.lights.lightWalls(false);
  }

  /**
   * The rest of the opening goes by behind a short fade: the camera stands in the hall, and every light wall lights up.
   *
   * @returns Whether an opening was under way.
   */
  skipOpening(): boolean {
    if (!this.endOpening()) {
      return false;
    }
    this.enter('travelling');
    if (this.help.isReady()) {
      this.cut();
    } else {
      this.cutTo(this.place);
    }
    this.lights.lightWalls(false);
    return true;
  }

  setMoveStyle(how: 'fly' | 'cut'): void {
    this.style = how;
    if (this.stage) {
      // A glide under way stops, and the camera goes on behind the fade.
      this.stage.walk.glides = how === 'fly';
    }
  }

  /**
   * The picture follows the space that the page takes, so that the car stays in the middle of what is free, and
   * the lens of a car widens until the car fits there.
   */
  setCoveredArea(pixels: CoveredArea): void {
    this.framing.wanted = { ...pixels };
    // The picture glides there, and at a car the lens with it.
    this.startMoving();
  }

  /**
   * The wheel or a drag takes the visitor along the hall.
   *
   * @returns Whether the walk took the move.
   */
  push(by: number): boolean {
    return this.walk((walk) => walk.push(by));
  }

  /**
   * A key or a button takes the visitor to the next car.
   *
   * @returns Whether the walk took the move.
   */
  step(direction: 1 | -1, held = false): boolean {
    return this.walk((walk) => walk.step(direction, held));
  }

  /** The visitor holds the canvas now, or has let go of it. */
  hold(holding: boolean): void {
    this.held = holding;
    if (!holding) {
      this.stage?.walk.letGo();
    }
  }

  /**
   * Turns the camera around the car where it stands, so that the car turns with the finger: the camera goes to its
   * left when the finger goes right, as in a map, and higher when the finger goes down. All in degrees.
   */
  turn(right: number, up: number, how: 'at once' | 'glide' = this.glides()): void {
    const turns = this.turnable();
    if (turns) {
      // Always the same way round, as seen from above, wherever the camera is.
      turns.car.turn(-noseToTheRight(turns.at.place) * right, up, how);
      this.showTurned(how);
    }
  }

  /** Zooms at a car: from the lens of the view down to 20° (docs/engine.md). */
  zoom(notches: number, how: 'at once' | 'glide' = this.glides()): void {
    const turns = this.turnable();
    if (turns) {
      turns.car.zoomIn(notches / ZOOM_NOTCHES, how);
      this.showTurned(how);
    }
  }

  /**
   * A drag, as shares of the canvas. At a car it turns the car. On the street a finger moves the picture with it, so the
   * camera goes the other way, and higher when the finger goes down, as in the configurator. A mouse needs no drag there:
   * the camera goes with it.
   */
  drag(right: number, down: number, finger: boolean): void {
    if (this.rig !== 'entrance') {
      this.turn(right * TURN_DEG.across, down * TURN_DEG.down, 'at once');
    } else if (this.stage && finger && this.style === 'fly') {
      this.stage.street.lookBy(-2 * right, 2 * down);
      this.startMoving();
    }
  }

  /** On the street the camera goes a little with the mouse, unless the visitor asked for less motion. */
  lookAround(mouse: { x: number; y: number } | null): void {
    const { framing, stage } = this;
    const { canvasSize } = framing;
    if (this.rig !== 'entrance' || this.style === 'cut' || !mouse || !canvasSize || !stage) {
      return;
    }
    stage.street.lookFrom(
      (mouse.x / canvasSize.width) * 2 - 1,
      1 - (mouse.y / canvasSize.height) * 2,
    );
    this.startMoving();
  }

  /** Moves the camera on: a walk, a cut, a flight, the opening, a look around, and the picture that follows the panel. */
  advance(elapsedMs: number): void {
    if (this.stage && this.walks) {
      this.walkOn(elapsedMs, this.stage.walk);
    }
    if (this.opens) {
      this.startMoving();
    }
    if (this.moving) {
      this.moveOn(elapsedMs);
    }
  }

  /**
   * The visitor arrives once the hall is ready to be drawn and the camera stands: not while the picture is still empty,
   * nor while it moves or fades.
   *
   * @param opened The opening that has just landed: the light walls then light up one after another, at its times.
   */
  arriveWhenLoaded(opened: Opening | null = null): void {
    const moves = this.flies || this.fade.runs;
    if (!this.help.isReady() || !this.place || this.arrived || this.disposed || moves) {
      return;
    }
    this.isThere = true;
    this.help.arrived();
    this.enter(stateAt(this.place));
    this.lights.lightWalls(true, opened);
    this.events.emit('arrived', this.place);
    this.tellTurned();
  }

  /** The picture that the name on the wall of a bay fits, by the bay's name. Empty where it stands as drawn. */
  namePictures(): (anchor: string) => Shot | null {
    const { framing, place, stage } = this;
    if (!stage) {
      return () => null;
    }
    if (place?.at === 'car' || place?.at === 'configure') {
      const at = framing.carAt(place.slug);
      const { view } = place;
      const shot = at && orbitShot(at.place, framing.fitted(view, orbitOf(view), at));
      return (anchor) => (anchor === at?.bay.anchor ? shot : null);
    }
    // From the street the walls lie far inside, behind the doors, and the edges of the picture cut no name.
    if (place?.at === 'entrance') {
      return () => null;
    }
    // While the visitor walks, the stop nearest the camera.
    const { path, walk } = stage;
    const stop = place && !this.walks ? path.clamp(place.position) : Math.round(walk.position);
    const shot = framing.hallShot(path, stop);
    return () => shot;
  }

  /**
   * Shows again where the camera stands, after the canvas or the panel changed, with a lens that fits: at a car and on
   * the street. In the hall the lens follows the shape of the canvas alone. A move arrives at the new picture by itself.
   */
  reshow(): void {
    if (this.isOpening || this.fade.isDown) {
      return;
    }
    if (this.flight) {
      // On the way the names glide to their places in the free picture as it is now.
      this.lights.placeNames('glide');
      return;
    }
    const at = this.atCar && this.framing.carAt(this.atCar.slug);
    if (this.atCar && at) {
      this.show(this.framing.carShot(this.atCar, at));
      this.loop.invalidate();
    } else if (this.place?.at === 'entrance' && this.stage) {
      this.show(this.shotOf(this.place, this.stage));
      this.loop.invalidate();
    } else if (!this.atCar && this.shot) {
      this.show({ ...this.shot, lensDeg: this.framing.hallLens });
    }
    this.lights.placeNames('at once');
  }

  /** Gives the camera its lens, for the canvas as it is now. */
  useLens(): void {
    applyLens(this.eye, this.lensDeg, this.framing.screen);
  }

  /** The graphics card has dropped the picture. The visitor arrives again when there is a new one. */
  lose(): void {
    this.isThere = false;
  }

  dispose(): void {
    this.disposed = true;
    this.stage = null;
  }

  private get walks(): boolean {
    return this.move?.kind === 'walking';
  }

  private get flight(): Flying | null {
    return this.move?.kind === 'flying' ? this.move : null;
  }

  /**
   * Whether an opening plays, or can begin: the hall is there with every car, and the canvas shows it. Until then the
   * loop rests.
   */
  private get opens(): boolean {
    return (
      this.move?.kind === 'opening' &&
      this.help.isReady() &&
      this.framing.canvasSize !== null &&
      (this.move.from !== null || this.bays.stand(this.bays.cars))
    );
  }

  /** Whether a cut leads to a place whose cars are not there yet. It fades the picture down, and waits in the dark. */
  private get cutWaitsForCars(): boolean {
    return this.fade.isDown && !this.bays.stand(this.carsHere);
  }

  private startMoving(): void {
    this.moving = true;
    this.help.run();
  }

  /** Changes the state of the camera rig, as far as the table in docs/engine.md allows. */
  private enter(next: RigState): void {
    if (next !== this.rig && mayFollow(this.rig, next)) {
      this.state = next;
    }
  }

  /**
   * Lets the wheel, a drag or a key move the visitor: in the hall, once it is there, and while the canvas shows
   * it. Behind the other pages the canvas lies hidden, and the hall is still the engine's place.
   */
  private walk(move: (walk: HallWalk) => void): boolean {
    if (!this.stage || this.rig !== 'hall' || !this.framing.canvasSize) {
      return false;
    }
    const { walk } = this.stage;
    move(walk);
    this.walkedTo(walk.position);
    if (walk.moving) {
      this.move = { kind: 'walking' };
      this.help.run();
    }
    this.loop.invalidate();
    return true;
  }

  /** Ends a glide through the hall where it is. */
  private stopWalking(): void {
    const walk = this.stage?.walk;
    walk?.cutTo(walk.position);
    if (this.walks) {
      this.move = null;
    }
  }

  private walkOn(elapsedMs: number, walk: HallWalk): void {
    if (walk.advance(elapsedMs, this.held)) {
      this.walkedTo(walk.position);
    }
    const { jump } = walk;
    if (jump !== null) {
      // For a visitor who asked for less motion: the camera goes there behind a short fade, which puts it at
      // the place once the picture is dark.
      this.goal = { at: 'hall', position: jump };
      if (!this.fade.isDown) {
        this.cut();
      }
    }
    if (!walk.moving) {
      // The visitor stands still: the hall rests, and this is the place where they are now.
      this.move = null;
      this.goal = { at: 'hall', position: walk.position };
    }
  }

  /** The visitor is at a hall position now: move the camera, and tell the dial if the place is new. */
  private walkedTo(position: number): void {
    const stop = Math.round(this.hallPosition);
    this.setNeedle(position);
    if (this.stage) {
      this.show(this.framing.hallShot(this.stage.path, position));
    }
    // Halfway to the next stop the names set off for their places there.
    if (Math.round(position) !== stop) {
      this.lights.placeNames('glide');
    }
  }

  /** Moves the needle of the dial. */
  private setNeedle(position: number): void {
    if (position !== this.hallPosition) {
      this.position = position;
      this.events.emit('hallPosition', position);
    }
  }

  /** Moves on whatever moves the picture by itself. */
  private moveOn(elapsedMs: number): void {
    const { stage } = this;
    const faded = this.fade.advance(elapsedMs, {
      mayMove: () => !this.cutWaitsForCars,
      move: () => {
        // The picture is dark: it leaves the panels their place at once.
        this.framing.settle();
        this.putCamera(this.place);
      },
    });
    if (faded) {
      this.arriveWhenLoaded();
    }
    if (this.flight) {
      this.flyOn(elapsedMs, this.flight.course);
    }
    const waited = this.help.pictures() >= PICTURES_BEFORE_TIME_COUNTS;
    if (stage && this.move?.kind === 'opening' && this.opens && waited) {
      this.openOn(elapsedMs, this.move, stage);
    }
    const turns = !this.flight && !this.fade.runs && !!this.atCar?.advance(elapsedMs);
    if (turns) {
      this.reshowCar();
    }
    const looks = this.rig === 'entrance' && !!stage?.street.advance(elapsedMs);
    if (looks) {
      this.reshow();
    }
    const following = this.followPanel(elapsedMs);
    this.moving =
      this.flight !== null || this.fade.runs || this.opens || turns || looks || following;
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
    this.endFlight();
    this.atCar = carOf(place);
    const { stage } = this;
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
    this.lights.cutTo(this.bays.anchorAt(place));
    this.lights.placeNames('at once');
  }

  /** A cut: the picture fades down, the camera moves, and the picture fades up again. */
  private cut(): void {
    this.endFlight();
    this.fade.begin();
    this.startMoving();
  }

  /**
   * The way in from the street. It begins once the hall can be drawn: until then the camera stays outside, before the
   * closed gate.
   */
  private open(): void {
    // Whoever is quick asks for it before the picture of the street has faded up.
    this.enter('entrance');
    this.enter('opening');
    this.move = { kind: 'opening', times: new Opening(), from: null };
    this.events.emit('opening', 'waiting');
  }

  /** @returns Whether an opening was under way. */
  private endOpening(): boolean {
    const opens = this.isOpening;
    if (opens) {
      this.move = null;
      // The picture did not follow the panel while the opening waited, and the loop may rest. Now it follows again.
      this.startMoving();
      this.events.emit('opening', 'over');
    }
    return opens;
  }

  /** Moves the opening on: the gate, and the camera on its way through it. */
  private openOn(elapsedMs: number, opening: ComingIn, stage: Stage): void {
    if (!opening.from) {
      // Seen anew: the canvas may have got another shape while the opening waited, as a phone that was turned.
      const shot = this.shotOf({ at: 'entrance' }, stage);
      opening.from = { shot, covered: { ...this.framing.covered } };
      this.needle = { from: this.hallPosition, to: this.positionOf(this.place!, stage) };
      this.events.emit('opening', 'playing');
    }
    const { times, from } = opening;
    times.advance(elapsedMs);
    stage.hall.gate.open = times.gate;
    this.setNeedle(MathUtils.lerp(this.needle.from, this.needle.to, times.glide));
    // The panel of the street has gone. The picture takes its place on the way, and does not hurry there.
    this.framing.goFrom(from.covered, times.glide);
    this.show(blendShots(from.shot, this.shotOf(this.place, stage), times.glide));
    if (times.landed) {
      this.endOpening();
      // While the walls are still dark, and the panel of the street no longer takes a part of the picture.
      this.lights.placeNames('at once');
      this.landed(times);
    }
  }

  /**
   * Starts the move to a place from where the camera is now: around the car when it is at the same car or on its
   * way around it, and along the hall otherwise. A move along the hall that is under way goes over into the new one.
   */
  private flyTo(place: Destination, stage: Stage): void {
    const { framing } = this;
    const car = carOf(place);
    const now = this.orbitNow();
    const at = car && framing.carAt(car.slug);
    const end = this.shotOf(place, stage);
    const before = this.flight?.course;
    // Both ways start at the picture shown now, whose lens may have widened on the way for a panel that came later.
    let course: Course;
    let around: Flying['around'] = null;
    if (car && at && now?.slug === car.slug) {
      const from = { ...now.orbit, lensDeg: this.shot!.lensDeg };
      const to = framing.carOrbit(car, at);
      around = { slug: car.slug, from, to };
      course = fly(aroundTheCar(at.place, from, to), before);
    } else {
      course = fly(alongTheHall(this.shot!, end, stage.middle), before);
    }
    // The panel of the page may come after the move began, and the canvas may change on the way. Whoever comes back
    // from a page to read sets off before the canvas has a size again.
    course = towardsShot(course, end, () => this.shotOf(place, stage));
    this.move = { kind: 'flying', course, around };
    this.atCar = null;
    this.needle = { from: this.hallPosition, to: this.positionOf(place, stage) };
    this.lights.headFor(this.bays.anchorAt(place));
    this.startMoving();
    this.lights.placeNames('glide');
  }

  private endFlight(): void {
    if (this.flight) {
      this.move = null;
    }
  }

  private flyOn(elapsedMs: number, course: Course): void {
    course.advance(elapsedMs);
    this.show(course.shot);
    this.setNeedle(MathUtils.lerp(this.needle.from, this.needle.to, course.progress));
    this.lights.goAlong(course.progress);
    if (course.leftMs <= OPEN_BEFORE_ARRIVAL_MS) {
      this.lights.lightWalls(true);
    }
    if (course.done) {
      this.landed();
    }
  }

  /**
   * The move has ended, and the camera stands at its place.
   *
   * @param opened The opening, when that was the move.
   */
  private landed(opened: Opening | null = null): void {
    this.endFlight();
    this.atCar = carOf(this.place);
    if (this.place?.at === 'hall') {
      this.stage?.walk.cutTo(this.place.position);
    }
    this.setNeedle(this.needle.to);
    this.lights.catchUp();
    this.arriveWhenLoaded(opened);
  }

  /**
   * Lets the picture follow the space that the page takes, a little more with every frame.
   *
   * @returns Whether it still has a part of that way before it, and goes it by itself.
   */
  private followPanel(elapsedMs: number): boolean {
    // A cut moves nothing that the visitor sees: the picture waits for the dark, and then stands in its place. The
    // opening takes the picture there itself.
    if (this.framing.fitsThePage || this.isOpening || this.fade.isDown) {
      return false;
    }
    this.framing.follow(elapsedMs);
    // At a car the lens follows, so that the car always fits what the panel leaves free.
    this.reshow();
    return !this.framing.fitsThePage;
  }

  /** The view of a car where the camera is now, as numbers: at the car, or on its way around it. */
  private orbitNow(): { slug: string; orbit: Orbit } | null {
    const { atCar, flight, framing } = this;
    if (flight?.around) {
      const { slug, from, to } = flight.around;
      return { slug, orbit: blendOrbits(from, to, flight.course.progress) };
    }
    const at = atCar && framing.carAt(atCar.slug);
    return atCar && at ? { slug: atCar.slug, orbit: framing.carOrbit(atCar, at) } : null;
  }

  /** The shot of a place: outside, at a hall position, or at a view of a car with a lens that fits the car. */
  private shotOf(place: Destination | null, { path, street }: Stage): Shot {
    const { framing } = this;
    if (place?.at === 'entrance') {
      return street.shot(framing.screen);
    }
    const car = carOf(place);
    const at = car && framing.carAt(car.slug);
    if (car && at) {
      return framing.carShot(car, at);
    }
    const position = place?.at === 'hall' ? path.clamp(place.position) : this.hallPosition;
    return framing.hallShot(path, position);
  }

  /** Where a place is on the dial: outside 0, a car at the position of its bay. */
  private positionOf(place: Destination, { path }: Stage): number {
    if (place.at === 'entrance') {
      return 0;
    }
    if (place.at === 'hall') {
      return path.clamp(place.position);
    }
    return this.bays.positionOf(this.bays.anchorAt(place)) ?? this.hallPosition;
  }

  /** Points the camera. Its lens follows when the picture is drawn, which knows the size of the canvas. */
  private show(shot: Shot): void {
    this.shot = shot;
    this.eye.position.copy(shot.at);
    this.eye.quaternion.copy(quaternionOf(shot));
  }

  /** How a button turns or zooms a car: at once for a visitor who asked for less motion. */
  private glides(): 'at once' | 'glide' {
    return this.style === 'fly' ? 'glide' : 'at once';
  }

  /** The car that a visitor can turn, where the camera stands at one. */
  private turnable(): { car: TurnedCar; at: CarAt } | null {
    const car = standsAtCar(this.rig) ? this.atCar : null;
    const at = car && this.framing.carAt(car.slug);
    return car && at ? { car, at } : null;
  }

  /** Shows the car as the visitor has turned it, now or in the next frames, and tells the page. */
  private showTurned(how: 'at once' | 'glide'): void {
    if (how === 'glide') {
      this.startMoving();
    } else {
      this.reshowCar();
    }
    this.tellTurned();
  }

  /** Points the camera at the car where it stands, as the visitor has turned it. */
  private reshowCar(): void {
    const turns = this.turnable();
    if (turns) {
      this.show(this.framing.carShot(turns.car, turns.at));
      this.loop.invalidate();
    }
  }

  /** Tells the page from where the car is seen, or will be when a glide ends. */
  private tellTurned(): void {
    const turns = this.turnable();
    if (turns) {
      const { goal, byHand } = turns.car;
      const ends = turns.car.ends(noseToTheRight(turns.at.place));
      this.events.emit('turned', { ...goal, byHand, ends });
    }
  }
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
