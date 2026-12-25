import { computed, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { CoveredArea, Destination, EngineEvents, Quality, Turn } from '../../showroom/contract';
import { PREFERS_REDUCED_MOTION } from '../core/reduced-motion';
import { Choice } from './choices';
import { Preferences } from './preferences';

/** What the engine reports, and that it did not come itself or broke off, which only the page can say. */
export type Problem = EngineEvents['problem'] | { kind: 'engine-failed'; detail: string };

/** The visitor can try again to get it. */
const isNotLoaded = ({ kind }: Problem) => kind === 'model-failed' || kind === 'engine-failed';

/** The engine itself, or the model of the hall in any version. Without a car there is a picture, but not without these. */
const isTheHall = ({ kind, detail }: Problem) =>
  kind === 'engine-failed' || /^hall\/[^/]+\/hall\.glb\b/.test(detail);

/** What the page knows about the 3D picture. SceneBridge keeps it up to date, components read it. */
@Injectable({ providedIn: 'root' })
export class SceneStore {
  /**
   * Where the visitor is meant to be: where the address says, or a view that the ?perf panel jumped to. Empty on
   * a page without the hall. Compared by value, so an address that only repeats the place moves nothing.
   */
  readonly destination = signal<Destination | null>(null, {
    equal: (one, other) => JSON.stringify(one) === JSON.stringify(other),
  });

  /** A page of a car says so until the catalogue has come, which tells where in the hall the car stands. */
  readonly placeComes = signal(false);

  /** Whether the page lies over the hall. The frame around it looks like that from the first moment on. */
  readonly overHall = computed(() => this.destination() !== null || this.placeComes());

  /**
   * Whether the visitor waits for the picture of the place where they are, or are going: from the start until the first
   * picture, and again when they go on to cars that have not come yet.
   */
  readonly waiting = signal(true);

  /** How much has come of the files for which the visitor waits. Empty before the first number. */
  readonly progress = signal<EngineEvents['progress'] | null>(null);

  /** Where the camera stands. Empty while it travels, and before the hall is loaded. */
  readonly arrived = signal<Destination | null>(null);

  /** True once the hall is loaded and has been on the screen. */
  readonly ready = signal(false);

  /**
   * Whether the picture of this place looks as it will stay: the car is detailed, and the light walls are as bright as
   * they get.
   */
  readonly complete = signal(false);

  /**
   * "lost" while the graphics card has dropped the picture and the engine gets it back, "gone" when there will be none
   * any more: the card does not bring it back, or the engine did not start or broke off. Still pictures stand in then.
   */
  readonly picture = signal<'there' | 'lost' | 'gone'>('there');

  /** Whether the way in from the street is under way, from the click on the gate until the camera has landed. */
  readonly opening = signal(false);

  /**
   * Whether the page waits for the opening to end. When the hall did not load it does not, and the names of the cars
   * still lead to them.
   */
  readonly opens = computed(() => this.opening() && (this.ready() || !this.failed()));

  /** How often the visitor has skipped the opening. */
  readonly skips = signal(0);

  /**
   * Where the needle of the dial stands: 0 = doors, 1 = first bay, 2 = second bay, and 1.5 halfway between them.
   * It goes with the camera, also on its way to a car.
   */
  readonly hallPosition = signal(0);

  /**
   * Where the page of the hall opens, as a hall position: where the visitor last stood there, or before the car that
   * they come from.
   */
  readonly standingInHall = signal(0);

  /** The last step through the hall that a button asked for. Each press is a new one. */
  readonly step = signal<{ by: 1 | -1 } | null>(null);

  /** Whether the visitor has taken a step in the hall since they opened the page. Until then the hall says how. */
  readonly walked = signal(false);

  /** The level that the engine is on. */
  readonly quality = signal<Quality | null>(null);

  /**
   * The level that somebody chose: the visitor in the menu "Settings", also on an earlier visit, or a developer in the
   * address or in the ?perf panel. On "auto" the engine chooses again. Empty: nobody has chosen, and it does so anyway.
   */
  readonly chosenQuality = signal<Quality | 'auto' | null>(null);

  /**
   * What somebody tries on a car, one choice for each of its groups: a paint in the ?perf panel, or a colour that no
   * paint has. The car shows it until this is empty again, and nothing keeps it. What the visitor makes of a car stands
   * in the BuildStore.
   */
  readonly tried = signal<{ slug: string; choices: readonly Choice[] } | null>(null);
  /** A name that the ?perf panel tries on the light wall of a car, such as the widest that a wall must hold. */
  readonly triedWallText = signal<{ slug: string; text: string } | null>(null);
  /**
   * Whether the ?perf panel lit the light walls or faded them down. Empty: as the engine decides, which lights
   * them in the hall (section 2.4 of PLAN.md).
   */
  readonly wallsLit = signal<boolean | null>(null);

  /** True when the engine was started to measure its frames, as "?perf" asks: then the panel shows them. */
  readonly measuring = signal(false);

  /** True when it was started to measure the tour of "?bench". */
  readonly benching = signal(false);

  /** What the frames of the last second cost. Only while the engine measures them for the ?perf panel. */
  readonly measured = signal<EngineEvents['measured'] | null>(null);

  /**
   * Every frame of an engine that measures, for the ?bench tour. Each of them counts, and none may make the page look
   * for changes, so they are events and no signal.
   */
  readonly frames = new Subject<EngineEvents['frame']>();

  readonly problems = signal<readonly Problem[]>([]);

  /**
   * How the camera moves: it flies, or it cuts with a short fade. The visitor chooses it in the settings. Until then it
   * cuts for whoever asked the system for less motion.
   */
  readonly moveStyle = computed<'fly' | 'cut'>(() =>
    (this.preferences.glide() ?? !this.reducedMotion()) ? 'fly' : 'cut',
  );

  /** From where the car is seen, once the camera has arrived at it, and in which directions it goes no further. */
  readonly turned = signal<EngineEvents['turned'] | null>(null);

  /** A step by which a button turns or zooms the car, or a piece of one. Each of them counts, so they are events too. */
  readonly turns = new Subject<{ way: Turn; share: number }>();

  /**
   * Whether the visitor has looked at a car from somewhere else since they opened the page: they have turned or zoomed
   * it, pressed a view or opened the buttons that turn it. Until then the picture says how.
   */
  readonly lookedAround = signal(false);

  /** How often the visitor has turned or zoomed a car themselves, by hand or with a button. A drag counts many times. */
  readonly ownTurns = signal(0);

  /** Whether the buttons that turn a car are open beside its views. They stay so until the visitor closes them. */
  readonly padIsOpen = signal(false);

  /**
   * How often a view button was pressed. A second press of the same view leaves the address as it is, and the
   * router does nothing. Counted, it takes the camera back to the view as it was before the visitor turned it.
   */
  readonly viewPresses = signal(0);

  /** The space that the parts of the page take over the picture: at each edge the most that one of them takes. */
  readonly covered = computed<CoveredArea>(() => {
    const areas = [...this.panels().values()];
    return {
      top: Math.max(0, ...areas.map(({ top }) => top)),
      right: Math.max(0, ...areas.map(({ right }) => right)),
      bottom: Math.max(0, ...areas.map(({ bottom }) => bottom)),
    };
  });

  /** False when there is no 3D picture to wait for: this browser cannot draw one, or it is gone. */
  readonly canDraw = signal(true);

  /** How often the visitor has pressed "Try again". */
  readonly attempts = signal(0);

  /** The files that did not load, and the engine if it did not. The visitor can try again. */
  readonly notLoaded = computed(() => this.problems().filter(isNotLoaded));

  /** Whether the hall is among them, without which there is no picture. */
  readonly failed = computed(() => this.notLoaded().some(isTheHall));

  private readonly preferences = inject(Preferences);
  private readonly reducedMotion = inject(PREFERS_REDUCED_MOTION);
  private readonly panels = signal<ReadonlyMap<symbol, CoveredArea>>(new Map());

  /** One step through the hall: on to the next car, or back to the one before. */
  walk(by: 1 | -1): void {
    this.step.set({ by });
  }

  /** A panel says how much of the picture it takes now. */
  cover(panel: symbol, area: CoveredArea): void {
    this.panels.update((panels) => new Map(panels).set(panel, area));
  }

  /** A panel has gone. */
  uncover(panel: symbol): void {
    this.panels.update((panels) => {
      const left = new Map(panels);
      left.delete(panel);
      return left;
    });
  }

  report(problem: Problem): void {
    this.problems.update((problems) => [...problems, problem]);
  }

  /** Whoever loads files watches "attempts" and then asks for the missing ones once more. */
  tryAgain(): void {
    this.problems.update((problems) => problems.filter((problem) => !isNotLoaded(problem)));
    this.attempts.update((attempts) => attempts + 1);
  }
}
