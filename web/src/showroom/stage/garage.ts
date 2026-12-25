import { Box3, Object3D } from 'three';
import { CarModel, settingOf } from '../cars/car-model';
import { RimSupply } from '../cars/wheel-slots';
import { BayCar, OptionEffect } from '../contract';
import { atOnce, Motion } from '../effects/glides';
import { handlerFor, Targets } from '../effects/handlers';
import { Problems } from '../problems';
import { Chores, Work } from '../render/chores';
import { FrameLoop } from '../render/frame-loop';
import { Painter } from '../render/painter';
import { AccentLight } from './accent-light';
import { Bay, Bays } from './bay';
import { ContactShadows } from './contact-shadow';
import { planDetails } from './detail-plan';
import { LampShadows } from './lamp-shadows';
import { LightWall } from './light-wall';
import { farOf, folderOf, ModelFiles } from './model-files';

/** What the garage asks the rest of the engine for. */
export interface GarageHelp {
  /** Whether the graphics card has dropped everything, and is not back yet. */
  isAway(): boolean;
  /** Whether everything is on its way to the graphics card already, for the first picture. */
  isSending(): boolean;
  /** The detailed model that the level wants, by its name in the folder of a car: "hero" or "lite". */
  detail(): string;
  compile(model: Object3D, what: string): Promise<void>;
  getReady(model: Object3D, what: string, signal?: AbortSignal): Promise<void>;
  paintPicture: Painter['paintPicture'];
  /** Colours on their way to what the visitor chose. */
  glides: Motion;
  /** Lights a model for the place where the camera is. */
  light(model: CarModel): void;
  /** Lets a model mirror the picture of its bay, or that of the hall until the bay has one. */
  lend(model: CarModel, anchor: string): void;
  /** Makes the picture of light of a bay, which its models mirror from then on. */
  addPicture(bay: Bay, point: Object3D): void;
  raiseWall(car: BayCar): Promise<void>;
  dressWall(wall: LightWall, effects: readonly OptionEffect[], motion: Motion): void;
  /** Colours may glide now. */
  keepChanging(): void;
  /** The download of the hall that is under way. */
  hall(): Promise<unknown> | null;
  /** A car has another box: whoever stands at it sees it with another lens. */
  reshow(): void;
  /** Something has come that the first picture may wait for. */
  goOnLoading(): void;
}

/** A car on its way into its bay. */
export interface Parking {
  /** Its light model has come, or does not come. */
  came: Promise<void>;
  /** It is shown, or did not come. */
  shown: Promise<void>;
  /** Its light wall is up as well. */
  done: Promise<void>;
}

/**
 * The cars in their bays: fetches their models, gets them ready for the graphics card, puts them into their bays in the
 * options that the visitor chose, and frees them. The light model of each car stays, and the detailed ones follow the
 * visitor (detail-plan.ts).
 */
export class Garage {
  /** The shadows of each car under its bay's spotlights and pendant. */
  readonly lampShadows = new LampShadows();
  /** The soft dark patch under each car. */
  private readonly shadows = new ContactShadows();
  /** The files of detailed models that did not come. They wait for "Try again". */
  private readonly failed = new Set<string>();
  /** Where the wheels of a detailed model get the rims of other cars. Nothing comes once the page has closed. */
  private readonly rims: RimSupply = {
    fetch: async (file) => (this.disposed ? null : await this.files.model(file)),
    prepare: (rim) => this.help.getReady(rim, 'a rim'),
    changed: () => this.loop.invalidate(),
  };
  private disposed = false;

  constructor(
    private readonly bays: Bays,
    private readonly files: ModelFiles,
    private readonly chores: Chores,
    private readonly loop: FrameLoop,
    private readonly problems: Problems,
    private readonly help: GarageHelp,
  ) {}

  /** How many detailed models are on their way. */
  get coming(): number {
    return [...this.bays.all].filter(({ coming }) => coming).length;
  }

  /**
   * Puts the light model of a car into its bay, and raises its light wall. A call for a bay waits for the one before
   * it, and then does what is left.
   *
   * @param after What comes first. Until then the car is not fetched.
   */
  park(car: BayCar, after?: Promise<unknown>): Parking {
    let tellCame!: () => void;
    let tellShown!: () => void;
    const came = new Promise<void>((resolve) => (tellCame = resolve));
    const shown = new Promise<void>((resolve) => (tellShown = resolve));
    const bay = this.bays.named(car.anchor);
    const before = bay.work;
    const done = (after?.then(() => before) ?? before)
      .then(() => this.parkNow(car, bay, tellCame, tellShown))
      .finally(() => {
        tellCame();
        tellShown();
      });
    bay.work = done;
    return { came, shown, done };
  }

  private async parkNow(car: BayCar, bay: Bay, came: () => void, shown: () => void): Promise<void> {
    if (this.disposed) {
      return;
    }
    const { help } = this;
    const file = farOf(car.assetFolder);
    const far = bay.far?.file === file ? null : await this.fetchCar(file);
    came();
    if (far) {
      // Dressed first, so that the graphics card compiles the shaders of the options that the visitor chose.
      this.dress(far, this.bays.effectsOf(car), atOnce);
      if (!help.isSending()) {
        void help.compile(far.root, far.file);
      }
    }
    // Only the hall knows where the bay is, and it may still be on its way.
    await help.hall();
    if (far && help.isSending()) {
      // It comes later than the first picture, which nothing may hold.
      help.lend(far, car.anchor);
      await help.getReady(far.root, far.file);
    }
    const point = this.bays.point(car.anchor);
    // The wall waits for its typeface, and the car does not wait for the wall.
    const wall = point && help.raiseWall(car);
    if (far) {
      this.put(far, bay, point);
    }
    bay.here = true;
    help.goOnLoading();
    this.loop.invalidate();
    shown();
    // Asked again, after "Try again": a rim that did not come is fetched once more.
    bay.detailed?.wheels?.retry();
    await wall;
  }

  /**
   * Fetches the detailed models that the visitor needs now, gives up those that nobody needs any more, and frees those
   * that the visitor has left behind (planDetails). It is called in every frame, because what the visitor needs changes
   * with every move, and whether the hall is quiet with everything that ends.
   *
   * @param stop The position of the car that the visitor is at, heads for or comes near.
   * @param quiet Whether the camera stands and no other work waits.
   */
  follow(stop: number, quiet: boolean): void {
    const at = new Map(
      this.bays.cars.flatMap((car): [number, BayCar][] => {
        const position = this.bays.positionOf(car.anchor);
        return position === null ? [] : [[position, car]];
      }),
    );
    const those = (which: (car: BayCar) => boolean) =>
      [...at].flatMap(([position, car]) => (which(car) ? [position] : []));
    const bayAt = (position: number) => this.bays.named(at.get(position)!.anchor);
    const file = ({ anchor }: BayCar) => this.bays.named(anchor).detailed?.file;
    const wanted = (car: BayCar) => this.fileOf(car);
    const { fetch, cancel, free } = planDetails(
      stop,
      [...at.keys()],
      {
        there: those((car) => file(car) === wanted(car)),
        old: those((car) => file(car) !== undefined && file(car) !== wanted(car)),
        coming: those(({ anchor }) => this.bays.named(anchor).coming !== null),
        failed: those((car) => this.failed.has(wanted(car))),
      },
      quiet,
    );
    this.giveUp(cancel.map(bayAt));
    for (const position of free) {
      this.leaveBehind(bayAt(position));
    }
    for (const position of fetch) {
      void this.bring(at.get(position)!);
    }
  }

  /**
   * Fetches the detailed model of a car, gets it ready while the frames go on, and puts it into its bay, unless it is
   * given up on the way.
   */
  private async bring(car: BayCar): Promise<void> {
    const bay = this.bays.named(car.anchor);
    const file = this.fileOf(car);
    const way = new AbortController();
    bay.coming = way;
    const model = await this.fetchCar(file, way.signal);
    if (model && !way.signal.aborted) {
      // Dressed first, so that the graphics card compiles the shaders of the options that the visitor chose.
      this.dress(model, this.bays.effectsOf(car), atOnce);
      this.help.lend(model, car.anchor);
      await this.help.getReady(model.root, model.file, way.signal);
      // The rims of another car come with it, so that it does not change once it is shown.
      await model.wheels?.settled();
    }
    if (model) {
      this.put(model, bay, way.signal.aborted ? null : this.bays.point(car.anchor));
    } else if (!way.signal.aborted) {
      this.failed.add(file);
    }
    if (bay.coming === way) {
      bay.coming = null;
    }
    // Its neighbours may come now.
    this.loop.wake();
  }

  /** Gives up the detailed models that are on their way: to these bays, or all of them. */
  giveUp(bays: Iterable<Bay> = this.bays.all): void {
    for (const bay of bays) {
      bay.coming?.abort();
      bay.coming = null;
    }
  }

  /** The detailed models that did not come are asked for once more. */
  tryAgain(): void {
    this.failed.clear();
  }

  /** Frees the detailed model in a bay that the visitor has left behind. Its car shows its light model again. */
  private leaveBehind(bay: Bay): void {
    const { far, detailed } = bay;
    if (!far || !detailed) {
      return;
    }
    far.root.visible = true;
    detailed.root.removeFromParent();
    detailed.dispose();
    bay.detailed = null;
    this.loop.invalidate();
  }

  /** The file of a car's detailed model on the level of now. */
  private fileOf({ assetFolder }: BayCar): string {
    return `${assetFolder}/${this.help.detail()}.glb`;
  }

  /** Fetches a model of a car and dresses it in the paint of the app. One that does not come is reported. */
  private async fetchCar(file: string, signal?: AbortSignal): Promise<CarModel | null> {
    const root = await this.files.model(file, signal);
    return root && new CarModel(file, root, this.rims);
  }

  /**
   * Puts a model of a car into its bay, if the page still wants it there on this level, and frees what it
   * replaces. The detailed model takes the place of the light one, which stays, hidden, for when the car is seen
   * from afar again.
   */
  private put(model: CarModel, bay: Bay, point: Object3D | null): void {
    const { help } = this;
    const car = this.bays.cars.find(({ anchor }) => anchor === bay.anchor);
    const wanted = car && (model.detailed ? this.fileOf(car) : farOf(car.assetFolder));
    if (!point || !car || model.file !== wanted) {
      // The bay is missing, the visitor has left, or the page or the level asks for another model meanwhile.
      model.dispose();
      return;
    }
    // A model of another car goes: the page has put a new car into this bay.
    const ofThisCar = (other: CarModel | null) =>
      other && folderOf(other.file) === folderOf(model.file) ? other : null;
    const far = model.detailed ? ofThisCar(bay.far) : model;
    const detailed = model.detailed ? model : ofThisCar(bay.detailed);
    for (const other of bay.models) {
      if (other !== far && other !== detailed) {
        other.root.removeFromParent();
        other.dispose();
      }
    }

    const effects = this.bays.effectsOf(car);
    this.dress(model, effects, atOnce);
    model.root.name = model.file;
    model.root.visible = model.detailed || !detailed;
    if (far && detailed) {
      far.root.visible = false;
    }
    if (model.root.visible) {
      // The accent light follows the model that is shown. Measured before the model stands in the bay, it has the
      // bay's directions.
      this.accentIn(bay, point, effects).fit(model.root);
    }
    // A child of the bay stands where the bay is, turned as the bay is turned.
    point.add(model.root);
    if (model.root.visible) {
      point.updateWorldMatrix(true, true);
      bay.box = new Box3().setFromObject(model.root);
      // A car that the camera stands at gets a lens that fits it.
      help.reshow();
    }
    bay.far = far;
    bay.detailed = detailed;
    if (!this.bays.parked.includes(bay)) {
      this.bays.parked.push(bay);
    }
    // A model that comes to a bay that has its picture mirrors it at once. The first waits for the picture.
    help.lend(model, bay.anchor);
    if (bay.shadowsOf !== folderOf(model.file) && !help.isAway()) {
      bay.shadowsOf = folderOf(model.file);
      bay.settling = true;
      void this.chores.add(this.settleIn(bay, point), 'standing').then((done) => {
        // When the graphics card has gone, all of them are done anew.
        if (done) {
          bay.settling = false;
          help.goOnLoading();
        }
      });
    }
    // The accent light may glide to the colour of a new car in the bay.
    help.keepChanging();
  }

  /**
   * What a car brings to its bay besides itself, worked out once, when its first model has come: the soft shadow under
   * it, the shadows of the bay's lamps, and the bay's picture of light, which every later car in the bay mirrors too.
   * The light model has the outline of the detailed one, so nothing is left to do when that one comes.
   */
  private *settleIn(bay: Bay, point: Object3D): Work {
    const root = (bay.far ?? bay.detailed)?.root;
    const { hall } = this.bays;
    if (!root || !hall) {
      return;
    }
    // One of the two is hidden while the other is shown, and a hidden car casts none.
    const { visible } = root;
    // The soft shadow is measured out of the bay, so that the model has the bay's directions. The shadows of the bay's
    // lamps fall from the model as it stands in its bay.
    root.visible = true;
    point.remove(root);
    this.shadows.lay(point, root);
    point.add(root);
    root.visible = visible;
    this.loop.invalidate();
    yield;
    root.visible = true;
    point.updateWorldMatrix(true, true);
    this.lampShadows.cast(
      root,
      point,
      hall.bayLamps(bay.anchor),
      ({ scene, camera, width, height }) => this.help.paintPicture(scene, camera, width, height),
    );
    root.visible = visible;
    this.loop.invalidate();
    yield;
    this.help.addPicture(bay, point);
    this.loop.invalidate();
  }

  /** Does the same for every car that still waits for it, because there was no graphics card when it came. */
  *settleAll(): Work {
    for (const bay of this.bays.parked) {
      const point = this.bays.point(bay.anchor);
      const model = bay.far ?? bay.detailed;
      if (point && model && bay.shadowsOf === null) {
        bay.shadowsOf = folderOf(model.file);
        yield* this.settleIn(bay, point);
      }
    }
  }

  /** Shows the light models too that wait behind the detailed ones, or hides them again. */
  showLightModels(all: boolean): void {
    for (const { far, detailed } of this.bays.parked) {
      if (far) {
        far.root.visible = all || !detailed;
      }
    }
  }

  /** The colours glide there, on the car and on its light wall. A car that is not in the hall yet shows them when it comes. */
  applyEffects(slug: string, effects: readonly OptionEffect[]): void {
    const { glides } = this.help;
    this.bays.choose(slug, effects);
    for (const car of this.bays.cars.filter((asked) => asked.slug === slug)) {
      const { models, wall, accent } = this.bays.named(car.anchor);
      for (const model of models) {
        this.dress(model, effects, glides);
      }
      if (wall) {
        this.help.dressWall(wall.wall, effects, glides);
      }
      if (accent) {
        this.dressAccent(accent, effects, glides);
      }
    }
    this.help.keepChanging();
  }

  /** Changes a model as the options of its car say. The light wall and the accent light stand in the bay. */
  private dress(model: CarModel, effects: readonly OptionEffect[], motion: Motion): void {
    model.dress(effects, motion, (target, place) => this.problems.lacks(target, place));
    this.help.light(model);
  }

  /**
   * The accent light around the car in a bay, made when the first car comes, in the colour of the car's option. It
   * lies in the bay and not in the car, so that it casts no shadow. For a car that takes the bay later, it glides
   * to the new colour, as the light wall does.
   */
  private accentIn(bay: Bay, point: Object3D, effects: readonly OptionEffect[]): AccentLight {
    if (bay.accent) {
      // For the detailed model of the same car, its colour is already there or on its way.
      this.dressAccent(bay.accent, effects, this.help.glides);
      return bay.accent;
    }
    const accent = new AccentLight();
    this.dressAccent(accent, effects, atOnce);
    point.add(accent.mesh);
    bay.accent = accent;
    return accent;
  }

  /** Changes the accent light around a car as the options of the car say. */
  private dressAccent(accent: AccentLight, effects: readonly OptionEffect[], motion: Motion): void {
    const targets: Targets = { materials: () => [], accent };
    for (const effect of effects) {
      if (
        effect.targetName === 'Accent_Glow' &&
        !handlerFor(effect.action).apply(effect, targets, motion)
      ) {
        this.problems.lacks(settingOf(effect), 'the hall');
      }
    }
  }

  /** The graphics card has dropped the shadows of the cars. They are worked out again once it is back (settleAll). */
  lose(): void {
    for (const bay of this.bays.all) {
      bay.shadowsOf = null;
      bay.settling = false;
    }
  }

  /** Frees the cars while they still stand in the hall: the hall would free only their shapes. */
  dispose(): void {
    this.disposed = true;
    for (const model of this.bays.parked.flatMap(({ models }) => models)) {
      model.root.removeFromParent();
      model.dispose();
    }
    // The accent lights too, which lie in the bays of the hall.
    for (const { accent } of this.bays.parked) {
      accent?.mesh.removeFromParent();
      accent?.dispose();
    }
    // The shadows too: they all share one shape, which the hall would free once for each of them.
    this.shadows.dispose();
    this.lampShadows.dispose();
  }
}
