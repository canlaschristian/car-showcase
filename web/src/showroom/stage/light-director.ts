import { Object3D, Scene } from 'three';
import { Opening } from '../camera/opening';
import { Shot } from '../camera/shot';
import { CarModel, settingOf } from '../cars/car-model';
import { BayCar, Destination, OptionEffect } from '../contract';
import { atOnce, Glides, Motion } from '../effects/glides';
import { handlerFor, Targets } from '../effects/handlers';
import { Problems } from '../problems';
import { Chores, Work } from '../render/chores';
import { FrameLoop } from '../render/frame-loop';
import { PICTURES_BEFORE_TIME_COUNTS } from '../render/pace';
import { Painter } from '../render/painter';
import { Bay, Bays, StandingWall, wallPointOf } from './bay';
import { CarLight } from './car-light';
import { Hall } from './hall';
import { LightPictures } from './light-pictures';
import { LightWall, sampleWall, wallSpec } from './light-wall';
import { AS_DRAWN, placeName } from './name-place';
import { DrawWall } from './wall-pattern';

/**
 * How strongly the picture of the lit hall lights the steel, the shades and the glass: as bright as the light that
 * Blender worked out. The cars have a number of their own (car-light.ts).
 */
const LIGHT_STRENGTH = 1;

/** What the light asks the rest of the engine for. */
export interface LightHelp {
  /** Where the visitor is, or is going. */
  place(): Destination | null;
  hasArrived(): boolean;
  /** Whether the way in from the street is under way. */
  isOpening(): boolean;
  /** The position of the car that the visitor is at, heads for or comes near. Empty while they pass cars by. */
  stop(): number | null;
  /** The picture that the name on the wall of a bay fits, by the bay's name. Empty where it stands as drawn. */
  namePictures(): (anchor: string) => Shot | null;
  /** How wide the free part of the picture is for its height. */
  freeAspect(): number;
  /** Whether the graphics card has dropped everything, and is not back yet. */
  isAway(): boolean;
  makeLight: Painter['makeLight'];
}

/**
 * The light that changes: the light walls behind the cars, with the names on them, the colours that glide, the light at
 * the car where the camera is (car-light.ts), and the pictures of all that, which the cars and the hall mirror.
 */
export class LightDirector {
  /** Colours on their way to what the visitor chose. */
  readonly glides = new Glides();
  /** Holds the shader of the light walls from the start, so that none of them waits for it. */
  readonly sampleWall = sampleWall();
  /** The light at a car: darker around it, and as bright on it as in the hall. */
  private readonly carLight = new CarLight(() =>
    this.bays.walls.map(({ anchor, wall }) => [anchor, wall] as const),
  );
  /** The pictures of light that everything mirrors. Empty until the hall is there. */
  private pictures: LightPictures | null = null;
  /**
   * Whether the ?perf panel faded every light wall up or down. It holds until the next move. Empty: the walls
   * follow the visitor (section 2.4 of PLAN.md).
   */
  private byHand: boolean | null = null;
  /** Ends the frames that follow one another while a colour glides or a wall fades. Empty while nothing does. */
  private endChanging: (() => void) | null = null;
  /** The time since the pictures of light were last made again while a light wall changed. */
  private sinceRelitMs = 0;
  /** Whether the pictures of light are being made again, one after another. */
  private relighting = false;
  private disposed = false;

  constructor(
    private readonly bays: Bays,
    private readonly scene: Scene,
    private readonly drawWall: DrawWall,
    private readonly chores: Chores,
    private readonly loop: FrameLoop,
    private readonly problems: Problems,
    private readonly help: LightHelp,
  ) {}

  /** What the exposure of the hall is multiplied by, for the place where the camera is. */
  get exposure(): number {
    return this.carLight.exposure;
  }

  /** Whether a colour glides or a wall fades. */
  get changes(): boolean {
    return this.endChanging !== null;
  }

  /** The hall is there, in the light of its lamps. From now on there are pictures of it. */
  enter(hall: Hall): void {
    this.pictures = new LightPictures(
      hall,
      () => this.bays.walls,
      (shown, from) => this.help.makeLight(shown, from),
    );
    this.scene.environment = this.pictures.ofTheHall;
    this.scene.environmentIntensity = LIGHT_STRENGTH;
  }

  /**
   * Puts up the light wall behind a car, or gives the wall that stands there the car's new name. Its picture waits
   * for the typeface, so a new wall fades up a moment after its car is shown, if the walls are lit.
   */
  async raiseWall(car: BayCar): Promise<void> {
    const bay = this.bays.named(car.anchor);
    const standing = bay.wall;
    if (standing?.text === car.wallText) {
      return;
    }
    const point = this.bays.wallPoint(car.anchor);
    if (!point) {
      return;
    }
    const spec = wallSpec(point);
    const pattern = await this.drawWall(car.wallText, spec).catch((cause: unknown) => {
      this.problems.flaw(`the light wall of ${car.slug}`, cause);
      return null;
    });
    const asked = this.bays.cars.find((other) => other.anchor === car.anchor);
    if (!pattern || this.disposed || asked?.wallText !== car.wallText) {
      // It could not be drawn, the visitor has left, or the page asks for another name meanwhile.
      pattern?.texture.dispose();
      return;
    }
    const effects = this.bays.effectsOf(car);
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
      const { anchor, wallText: text } = car;
      const raised: StandingWall = { anchor, wall, text, waits: PICTURES_BEFORE_TIME_COUNTS };
      bay.wall = raised;
      this.bays.walls.push(raised);
      // A wall that comes late glows as the others do. That of the car the camera flies to opens when it arrives.
      if (this.wallGlows(car.anchor, false)) {
        wall.fade('up');
      }
    }
    // A new name is as wide as it is: it takes its place in the view where the camera stands, or flies to.
    this.placeNames('at once');
    this.keepChanging();
  }

  /** Changes the light wall behind a car as the options of the car say. */
  dressWall(wall: LightWall, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], wall };
    for (const effect of effects) {
      if (
        effect.targetKind === 'wall' &&
        !handlerFor(effect.action).apply(effect, targets, motion)
      ) {
        this.problems.lacks(settingOf(effect), 'the hall');
      }
    }
  }

  /**
   * Fades the light walls by the rule of section 2.4 of PLAN.md: in the hall all of them glow; when the camera
   * leaves for a car, the walls of the others fade down, and the car's own opens as the camera arrives. For whoever
   * stands on the street they are dark, until the opening has landed.
   *
   * @param arriving Whether the camera arrives at its place now.
   * @param opened The opening that has just landed: the walls light up one after another, at its times.
   */
  lightWalls(arriving: boolean, opened: Opening | null = null): void {
    for (const { anchor, wall } of this.bays.walls) {
      const glows = this.wallGlows(anchor, arriving);
      if (glows !== null) {
        const position = this.bays.positionOf(anchor) ?? 0;
        wall.fade(glows ? 'up' : 'down', opened?.untilWall(position - 1) ?? 0);
      }
    }
    this.keepChanging();
  }

  /** Fades every light wall up or down, for the ?perf panel, until the next move. Walls that come later follow. */
  lightByHand(lit: boolean): void {
    this.byHand = lit;
    this.lightWalls(false);
  }

  /** The visitor moves on, and the light walls follow them again. */
  followVisitor(): void {
    this.byHand = null;
  }

  /** Whether a bay's light wall glows now. Empty for the car's own wall while the camera is on its way to it. */
  private wallGlows(anchor: string, arriving: boolean): boolean | null {
    if (this.byHand !== null) {
      return this.byHand;
    }
    const place = this.help.place();
    if (place?.at === 'entrance' || this.help.isOpening()) {
      return false;
    }
    if (place?.at !== 'car' && place?.at !== 'configure') {
      return true;
    }
    return anchor !== this.bays.anchorAt(place)
      ? false
      : arriving || this.help.hasArrived()
        ? true
        : null;
  }

  /**
   * Places the name on every light wall. Where the picture shows only part of a wall, as on an upright phone, the
   * name fits what it shows of the wall (name-place.ts). At a view of a car that is the name on the car's own wall,
   * in the view as the database stores it, so the name stays where it is while the visitor turns the car or zooms.
   * In the hall it is every name, in the picture of the stop where the visitor stands or goes.
   */
  placeNames(how: 'glide' | 'at once'): void {
    const fitIn = this.help.namePictures();
    const free = this.help.freeAspect();
    for (const { anchor, wall } of this.bays.walls) {
      const shot = fitIn(anchor);
      wall.placeName(shot ? placeName(wall.named(), shot, free) : AS_DRAWN, how);
    }
    if (this.wallsMoving()) {
      this.keepChanging();
    }
  }

  /** Lets frames follow one another while colours glide or walls fade, and draws the next one. */
  keepChanging(): void {
    if (!this.isStill()) {
      this.endChanging ??= this.loop.keepRunning();
    }
    this.loop.invalidate();
  }

  private wallsMoving(): boolean {
    return this.bays.walls.some(({ wall }) => wall.moving);
  }

  /** Whether no colour glides and no wall fades. */
  private isStill(): boolean {
    return !this.glides.moving && !this.wallsMoving();
  }

  /**
   * Moves the glides and the fades on. While a light wall changes, the pictures of light are made again as often
   * as the level allows, and once more when everything has come to rest.
   *
   * @param flies Whether the camera is on its way. Then no picture of light is made: one takes longer than a frame on a
   *   fast screen, which would then show a frame twice. The move makes them when it lands (catchUp).
   * @param everyMs How often the level allows it. Empty: only at the end.
   */
  advance(elapsedMs: number, flies: boolean, everyMs: number | null): void {
    if (!this.endChanging) {
      return;
    }
    this.glides.advance(elapsedMs);
    for (const standing of this.bays.walls) {
      if (standing.waits > 0) {
        standing.waits--;
      } else {
        standing.wall.advance(elapsedMs);
      }
    }
    this.lightByWalls();
    this.sinceRelitMs += elapsedMs;
    const still = this.isStill();
    if (!flies && (still || (everyMs !== null && this.sinceRelitMs >= everyMs))) {
      this.relight();
    }
    if (still) {
      this.endChanging();
      this.endChanging = null;
    }
  }

  /** The camera has landed. The light walls may have changed on the way, while no picture of light was made. */
  catchUp(): void {
    if (this.isStill()) {
      this.relight();
    }
  }

  /** The light of each wall on the floor, the brick and the boards follows its colour, its look and its brightness. */
  private lightByWalls(): void {
    for (const { anchor, wall } of this.bays.walls) {
      this.bays.hall?.lightWall(wallPointOf(anchor), wall.light, wall.radiance);
    }
  }

  /** The camera stands at this bay now, or at none: the cars and the hall around them take the light of the place. */
  cutTo(anchor: string | null): void {
    this.carLight.cutTo(anchor);
    this.lightForThePlace();
  }

  /** The camera sets off for this bay, or for a place without a car. */
  headFor(anchor: string | null): void {
    this.carLight.headFor(anchor);
  }

  /** @param progress How much of its way the camera has come, from 0 to 1. */
  goAlong(progress: number): void {
    if (this.carLight.changes) {
      this.carLight.advance(progress);
      this.lightForThePlace();
    }
  }

  private lightForThePlace(): void {
    for (const model of this.bays.parked.flatMap(({ models }) => models)) {
      this.light(model);
    }
    this.lightByWalls();
  }

  /** Lights a model for the place where the camera is. */
  light(model: CarModel): void {
    model.light(this.carLight);
  }

  /** Lets a model mirror the picture of its bay, or that of the hall until the bay has one. */
  lend(model: CarModel, anchor: string): void {
    const { pictures } = this;
    // Never the scene's own, which lights the steel, at a strength that a material cannot change.
    model.mirror(pictures?.ofBay(anchor) ?? pictures?.ofTheHall ?? null);
    this.light(model);
  }

  /** Lets both models in a bay mirror its new picture. */
  private lendTo({ anchor, models }: Bay): void {
    for (const model of models) {
      this.lend(model, anchor);
    }
  }

  /** Makes the picture of light of a bay, once, and lets its models mirror it. */
  addPicture(bay: Bay, point: Object3D): void {
    this.pictures?.addBay(bay.anchor, point);
    this.lendTo(bay);
  }

  /**
   * Makes the pictures of light again that show the light walls as they no longer are, one in every second piece of
   * work. While a wall still changes, that is only the two that the visitor sees: that of the bay in front of them and
   * that of the hall. Once everything has come to rest, it is all of them.
   */
  private relight(): void {
    this.sinceRelitMs = 0;
    if (this.pictures && !this.relighting && !this.help.isAway()) {
      this.relighting = true;
      void this.chores.add(this.renew(this.pictures), 'standing');
    }
  }

  private *renew(pictures: LightPictures): Work {
    try {
      do {
        const stop = this.help.stop();
        const first = stop === null ? null : (this.bays.hall?.bays.at(stop - 1)?.anchor ?? null);
        const all = this.isStill();
        for (const which of pictures.outOfDate(first, all)) {
          pictures.renew(which);
          this.scene.environment = pictures.ofTheHall;
          for (const bay of this.bays.parked) {
            // A bay that has no picture yet mirrors that of the hall.
            if (bay.anchor === which || !pictures.ofBay(bay.anchor)) {
              this.lendTo(bay);
            }
          }
          this.loop.invalidate();
          yield;
          // The graphics card needs longer for one than a quick screen gives a frame. With one in each frame, what is
          // left to do would pile up, until a frame comes late.
          yield;
          if (all && !this.isStill()) {
            // A wall changes again. When it has come to rest, all of them are made anew.
            break;
          }
        }
        // The walls may have changed and come to rest meanwhile, also during a flight, for which this work waits. Then
        // it goes round once more, for the pictures that it had made before.
      } while (this.isStill() && pictures.outOfDate(null, true).length > 0);
    } finally {
      this.relighting = false;
    }
  }

  /** The graphics card has dropped every picture of light. */
  lose(): void {
    this.pictures?.lose();
    for (const standing of this.bays.walls) {
      // The next picture is a first one again, and may hold the browser for a while.
      standing.waits = PICTURES_BEFORE_TIME_COUNTS;
    }
  }

  /** Makes the pictures again that the graphics card has dropped. */
  *renewLost(): Work {
    const { pictures } = this;
    while (pictures?.lost) {
      yield* this.renew(pictures);
    }
  }

  /** Frees the light walls while they stand on points of the hall, which would free their shapes but not their pictures. */
  dispose(): void {
    this.disposed = true;
    for (const { wall } of this.bays.walls) {
      wall.mesh.removeFromParent();
      wall.dispose();
    }
    this.sampleWall.dispose();
    this.pictures?.dispose();
    this.pictures = null;
  }
}
