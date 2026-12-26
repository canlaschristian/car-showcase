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
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { effectsOf } from '../data/choices';
import { DeveloperTools } from '../data/developer-tools';
import { LostCard } from '../data/lost-card';
import { Place } from '../data/place';
import { Preferences } from '../data/preferences';
import { SceneStore, Tried } from '../data/scene-store';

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
 * a click on a car in the picture, or on the gate, becomes the address where it leads (docs/page.md), and
 * what the visitor chooses in the configurator becomes the look of the car.
 */
@Injectable({ providedIn: 'root' })
export class SceneBridge {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly lostCard = inject(LostCard);
  private readonly preferences = inject(Preferences);
  private readonly place = inject(Place);
  private readonly scene = inject(SceneStore);
  private readonly tools = inject(DeveloperTools);
  private readonly router = inject(Router);
  private readonly errors = inject(ErrorHandler);
  private readonly engine = signal<ShowroomEngine | null>(null);
  /** The place that the page asked for last, and the one before it. */
  private to: Destination | null = null;
  private before: Destination | null = null;
  /** The engine that knows the place already. Another one has just come. */
  private led: ShowroomEngine | null = null;
  /** The car that shows what somebody tries on it, and not what the visitor has made of it. */
  private triedOn: string | null = null;

  /** Empty until the catalogue has come. */
  private readonly cars = computed<readonly BayCar[] | null>(() => {
    const triedText = this.tools.triedWallText();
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
      const to = this.place.now();
      // A second press of a view button changes no address, but takes the camera back to the view.
      this.place.repeats();
      if (to) {
        untracked(() => this.lead(engine, to));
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
      const lit = this.tools.wallsLit();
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
    const { scene, tools } = this;
    engine.on('progress', (progress) => scene.showProgress(progress));
    engine.on('waiting', (waits) => scene.letWait(waits));
    engine.on('departed', (place) => {
      scene.depart(place);
      tools.leaveWalls();
    });
    engine.on('turned', (turned) => scene.seeFrom(turned));
    engine.on('opening', (stage) => scene.playOpening(stage));
    engine.on('clicked', (goal) => {
      // The gate leads into the hall, as the button on the street does.
      void this.router.navigate(goal.thing === 'car' ? ['/cars', goal.slug] : ['/hall']);
    });
    engine.on('pointed', (goal) => scene.pointAt(goal));
    engine.on('arrived', (place) => scene.arriveAt(place));
    engine.on('complete', () => scene.settle());
    engine.on('hallPosition', (position) => {
      scene.moveNeedle(position);
      // Only a step in the hall moves the visitor's place there. In a flight the needle goes on alone.
      if (scene.arrived()?.at === 'hall') {
        this.place.standAt(position);
      }
    });
    engine.on('quality', (now) => {
      scene.drawOn(now);
      if (now.reason === 'slow') {
        this.preferences.keepFoundLevel(now.level);
      }
    });
    engine.on('problem', (problem) => {
      scene.report(problem);
      if (problem.kind === 'context-gone') {
        this.lostCard.gaveUp();
      }
    });
    engine.on('solved', ({ file }) => scene.solve(file));
    engine.on('measured', (second) => tools.measure(second));
    engine.on('frame', (frame) => tools.count(frame));
    this.engine.set(engine);
  }

  /** The engine is about to end, so it gets no command any more. */
  detach(): void {
    this.engine.set(null);
  }

  /** What somebody tries on a car shows for as long as they do. Then the car is again what the visitor has made of it. */
  private try(engine: ShowroomEngine, tried: Tried | null): void {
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
        this.scene.giveUp();
      }
    }
  }

  /**
   * Leads the engine to the place that the page asks for. A visitor who is quick opens the hall before the engine has
   * come: the page then shows the way to skip the opening already, and the engine is led in from the street once it is
   * here, so that it plays the opening as if it had been there all the time.
   */
  private lead(engine: ShowroomEngine | null, to: Destination): void {
    if (to !== this.to) {
      this.before = this.to;
      this.to = to;
      if (to.at !== 'hall') {
        this.scene.forgetStep();
      }
    }
    const how = this.scene.moveStyle();
    const opens = this.before?.at === 'entrance' && to.at === 'hall' && how === 'fly';
    if (!engine) {
      this.scene.playOpening(opens ? 'waiting' : 'over');
      return;
    }
    if (engine !== this.led) {
      this.led = engine;
      // From now on it says so itself. One that draws nothing plays no opening.
      this.scene.playOpening('over');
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
      this.scene.playOpening('over');
    }
  }
}
