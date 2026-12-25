import {
  computed,
  effect,
  ErrorHandler,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { BayCar, Destination, FileSizes, ShowroomEngine, Turn } from '../../showroom/contract';
import { hallPositionOf } from '../data/bays';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { effectsOf } from '../data/choices';
import { LostCard } from '../data/lost-card';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';

/**
 * So far, in positions, a movement in the hall is a step. A hand that rests on a touchpad moves the camera less, and the
 * walk takes it back (camera/hall-walk.ts).
 */
const STEP = 0.1;

/** One step of a button that turns a car, in degrees, and of one that zooms it, in notches of the wheel: a fifth. */
const TURN_DEG = 15;
const ZOOM_NOTCHES = 2;
const TURNS: Readonly<Record<Turn, (engine: ShowroomEngine, share: number) => void>> = {
  left: (engine, share) => engine.turnBy(-TURN_DEG * share, 0),
  right: (engine, share) => engine.turnBy(TURN_DEG * share, 0),
  higher: (engine, share) => engine.turnBy(0, TURN_DEG * share),
  lower: (engine, share) => engine.turnBy(0, -TURN_DEG * share),
  closer: (engine, share) => engine.zoomBy(ZOOM_NOTCHES * share),
  farther: (engine, share) => engine.zoomBy(-ZOOM_NOTCHES * share),
};

/**
 * The only class that talks to the 3D engine. It turns state into commands, and the engine's events into state:
 * a click on a car in the picture, or on the gate, becomes the address where it leads (section 2.3 of PLAN.md), and
 * what the visitor chooses in the configurator becomes the look of the car.
 */
@Injectable({ providedIn: 'root' })
export class SceneBridge {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly lostCard = inject(LostCard);
  private readonly preferences = inject(Preferences);
  private readonly scene = inject(SceneStore);
  private readonly router = inject(Router);
  private readonly errors = inject(ErrorHandler);
  private readonly engine = signal<ShowroomEngine | null>(null);
  /** The place that the page asked for last, and the one before it. */
  private place: Destination | null = null;
  private before: Destination | null = null;
  /** The engine that knows the place already. Another one has just come. */
  private led: ShowroomEngine | null = null;
  /** Whether the camera has arrived somewhere and the engine has not said yet how a car stands there. */
  private hasLanded = false;
  /** The car that shows what somebody tries on it, and not what the visitor has made of it. */
  private triedOn: string | null = null;

  /** Empty until the catalogue has come. */
  private readonly cars = computed<readonly BayCar[] | null>(() => {
    const triedText = this.scene.triedWallText();
    return this.catalogue.state() === 'ready'
      ? this.catalogue.bays().map(({ anchor, car }) => ({
          anchor,
          slug: car.slug,
          assetFolder: car.assetFolder,
          wallText: triedText?.slug === car.slug ? triedText.text : car.wallText,
          // As the visitor has left it on an earlier visit, or with its default options. What they choose from now on
          // comes as a command of its own, so it does not hand over the cars again.
          effects: effectsOf(untracked(() => this.build.choicesFor(car.slug))),
        }))
      : null;
  });

  constructor() {
    effect(() => {
      const engine = this.engine();
      const how = this.scene.moveStyle();
      if (engine) {
        untracked(() => engine.setMoveStyle(how));
      }
    });
    effect(() => {
      const engine = this.engine();
      const to = this.scene.destination();
      // A second press of a view button changes no address, but takes the camera back to the view.
      this.scene.viewPresses();
      if (to) {
        untracked(() => this.lead(engine, to));
      }
    });
    effect(() => {
      // Whoever goes back to the hall stands before the car that they come from.
      const to = this.scene.destination();
      const bay =
        to && 'slug' in to && this.catalogue.bays().find(({ car }) => car.slug === to.slug);
      if (bay) {
        this.scene.standingInHall.set(hallPositionOf(bay));
      }
    });
    effect(() => {
      const step = this.scene.step();
      if (step) {
        untracked(() => this.engine()?.walkBy(step.by));
      }
    });
    this.scene.turns.subscribe(({ way, share }) => {
      const engine = this.engine();
      if (engine) {
        TURNS[way](engine, share);
      }
    });
    effect(() => {
      if (this.scene.skips() > 0) {
        untracked(() => this.skipOpening());
      }
    });
    effect(() => {
      const engine = this.engine();
      const covered = this.scene.covered();
      if (engine) {
        untracked(() => engine.setCoveredArea(covered));
      }
    });
    effect(() => {
      const engine = this.engine();
      const cars = this.cars();
      const sizes = this.catalogue.sizes();
      // After "Try again" the same call fetches only what is still missing.
      this.scene.attempts();
      if (engine && cars) {
        untracked(() => void this.load(engine, cars, sizes));
      }
    });
    effect(() => {
      const engine = this.engine();
      const slug = this.build.slug();
      const effects = this.build.effects();
      // A car that the visitor leaves keeps its choices in the engine, in the hall too.
      if (engine && slug) {
        untracked(() => engine.applyEffects(slug, effects));
      }
    });
    effect(() => {
      const engine = this.engine();
      const tried = this.scene.tried();
      if (engine) {
        untracked(() => this.try(engine, tried));
      }
    });
    effect(() => {
      const engine = this.engine();
      const lit = this.scene.wallsLit();
      if (engine && lit !== null) {
        untracked(() => engine.setLightWalls(lit));
      }
    });
    effect(() => {
      const engine = this.engine();
      const level = this.scene.chosenQuality();
      if (engine && level) {
        untracked(() => engine.setQuality(level));
      }
    });
  }

  attach(engine: ShowroomEngine): void {
    engine.on('progress', (progress) => this.scene.progress.set(progress));
    engine.on('waiting', (waiting) => this.scene.waiting.set(waiting));
    engine.on('departed', () => {
      this.scene.arrived.set(null);
      this.scene.complete.set(false);
      this.scene.turned.set(null);
      // The engine follows its rule for the light walls again after every move.
      this.scene.wallsLit.set(null);
    });
    engine.on('turned', (turned) => {
      this.scene.turned.set(turned);
      if (!this.hasLanded) {
        this.scene.lookedAround.set(true);
        this.scene.ownTurns.update((turns) => turns + 1);
      }
      this.hasLanded = false;
    });
    engine.on('opening', (stage) => {
      this.scene.opening.set(stage !== 'over');
      if (stage === 'playing') {
        // The hall is on the screen, although nobody has arrived yet.
        this.scene.ready.set(true);
      }
    });
    engine.on('clicked', (thing) => {
      // The gate leads into the hall, as the button on the street does.
      void this.router.navigate(thing.thing === 'car' ? ['/cars', thing.slug] : ['/hall']);
    });
    engine.on('arrived', (place) => {
      this.hasLanded = true;
      this.scene.arrived.set(place);
      this.scene.ready.set(true);
    });
    engine.on('complete', () => this.scene.complete.set(true));
    engine.on('hallPosition', (position) => {
      this.scene.hallPosition.set(position);
      // Only a step in the hall moves the visitor's place there. In a flight the needle goes on alone.
      if (this.scene.arrived()?.at === 'hall') {
        this.scene.standingInHall.set(position);
        if (position >= STEP) {
          this.scene.walked.set(true);
        }
      }
    });
    engine.on('quality', ({ level, reason }) => {
      this.scene.quality.set(level);
      if (reason === 'slow') {
        this.preferences.keepFoundLevel(level);
      }
      if (reason === 'lost') {
        this.scene.picture.set('there');
      }
    });
    engine.on('problem', (problem) => {
      this.scene.report(problem);
      if (problem.kind === 'context-lost' || problem.kind === 'context-gone') {
        this.scene.picture.set(problem.kind === 'context-lost' ? 'lost' : 'gone');
        this.scene.arrived.set(null);
      }
      if (problem.kind === 'context-gone') {
        this.lostCard.gaveUp();
      }
    });
    engine.on('measured', (second) => this.scene.measured.set(second));
    engine.on('frame', (frame) => this.scene.frames.next(frame));
    this.engine.set(engine);
  }

  /** The engine is about to end, so it gets no command any more. */
  detach(): void {
    this.engine.set(null);
  }

  /** What somebody tries on a car shows for as long as they do. Then the car is again what the visitor has made of it. */
  private try(engine: ShowroomEngine, tried: ReturnType<SceneStore['tried']>): void {
    const before = this.triedOn;
    this.triedOn = tried?.slug ?? null;
    if (before && before !== this.triedOn) {
      engine.applyEffects(before, effectsOf(this.build.choicesFor(before)));
    }
    if (tried) {
      engine.applyEffects(tried.slug, effectsOf(tried.choices));
    }
  }

  /**
   * The engine reports a file that does not come, and goes on. After any other error the hall would never be there, so
   * the page shows still pictures instead of loading for ever. A picture that stands already stays.
   */
  private async load(
    engine: ShowroomEngine,
    cars: readonly BayCar[],
    sizes?: FileSizes,
  ): Promise<void> {
    try {
      await engine.load(cars, sizes);
    } catch (error) {
      this.errors.handleError(error);
      this.scene.report({ kind: 'engine-failed', detail: `It broke off: ${error}` });
      if (!this.scene.ready()) {
        this.scene.picture.set('gone');
      }
    }
  }

  /**
   * Leads the engine to the place that the page asks for. A visitor who is quick opens the hall before the engine has
   * come: the page then shows the way to skip the opening already, and the engine is led in from the street once it is
   * here, so that it plays the opening as if it had been there all the time.
   */
  private lead(engine: ShowroomEngine | null, to: Destination): void {
    if (to !== this.place) {
      this.before = this.place;
      this.place = to;
    }
    const how = this.scene.moveStyle();
    const opens = this.before?.at === 'entrance' && to.at === 'hall' && how === 'fly';
    if (!engine) {
      this.scene.opening.set(opens);
      return;
    }
    if (engine !== this.led) {
      this.led = engine;
      // From now on it says so itself. One that draws nothing plays no opening.
      this.scene.opening.set(false);
      if (opens) {
        engine.goTo({ at: 'entrance' }, how);
      }
    }
    engine.goTo(to, how);
  }

  private skipOpening(): void {
    const engine = this.engine();
    if (engine) {
      engine.skipOpening();
    } else {
      // The engine is led straight into the hall.
      this.before = null;
      this.scene.opening.set(false);
    }
  }
}
