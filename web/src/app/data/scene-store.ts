import { computed, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import {
  CoveredArea,
  Destination,
  EngineEvents,
  Goal,
  Quality,
  Turn,
} from '../../showroom/contract';
import { PREFERS_REDUCED_MOTION } from '../core/reduced-motion';
import { Choice } from './choices';
import { Preferences } from './preferences';

/** What the engine reports, and that it did not come itself or broke off, which only the page can say. */
export type Problem = EngineEvents['problem'] | { kind: 'engine-failed'; detail: string };

/**
 * What somebody tries on a car, one choice for each of its groups: a paint in the ?perf panel, or a colour that no paint
 * has.
 */
export interface Tried {
  slug: string;
  choices: readonly Choice[];
}

/** What a hint on the picture teaches: to walk through the hall, to open a car, to turn it, and to come closer to it. */
export type Gesture = 'walk' | 'view' | 'turn' | 'zoom';

/** What there is to teach at a place, in this order. */
const LESSONS: Readonly<Record<Destination['at'], readonly Gesture[]>> = {
  entrance: [],
  hall: ['walk', 'view'],
  car: ['turn', 'zoom'],
  configure: ['turn', 'zoom'],
};

const carAt = (place: Destination | null) => (place && 'slug' in place ? place.slug : null);

/** The visitor can try again to get it. */
const isNotLoaded = ({ kind }: Problem) => kind === 'model-failed' || kind === 'engine-failed';

/** The engine itself, or the model of the hall in any version. Without a car there is a picture, but not without these. */
const isTheHall = ({ kind, detail }: Problem) =>
  kind === 'engine-failed' || /^hall\/[^/]+\/hall\.glb\b/.test(detail);

/**
 * So far, in positions, a movement in the hall is a step. A hand that rests on a touchpad moves the camera less, and the
 * walk takes it back (camera/hall-walk.ts).
 */
const STEP = 0.1;

/**
 * What the page knows about the 3D picture, and what it asks of it. Everybody can read that. It changes only by the
 * methods below: SceneBridge passes on what the engine says, and the parts of the page say what the visitor does. Where
 * the visitor is says the page that is open (place.ts).
 */
@Injectable({ providedIn: 'root' })
export class SceneStore {
  private readonly preferences = inject(Preferences);
  private readonly reducedMotion = inject(PREFERS_REDUCED_MOTION);
  private readonly state = {
    waiting: signal(true),
    progress: signal<EngineEvents['progress'] | null>(null),
    arrived: signal<Destination | null>(null),
    ready: signal(false),
    complete: signal(false),
    picture: signal<'there' | 'lost' | 'gone'>('there'),
    canDraw: signal(true),
    problems: signal<readonly Problem[]>([]),
    attempts: signal(0),
    opening: signal(false),
    skips: signal(0),
    hallPosition: signal(0),
    step: signal<{ by: 1 | -1 } | null>(null),
    stepAhead: signal<1 | -1 | null>(null),
    pointed: signal<Goal | null>(null),
    learnt: signal<ReadonlySet<Gesture>>(new Set()),
    quality: signal<Quality | null>(null),
    chosenQuality: signal<Quality | 'auto' | null>(null),
    tried: signal<Tried | null>(null),
    turned: signal<EngineEvents['turned'] | null>(null),
    ownTurns: signal(0),
    padIsOpen: signal(false),
    panels: signal<ReadonlyMap<symbol, CoveredArea>>(new Map()),
  };
  private readonly turnSteps = new Subject<{ way: Turn; share: number }>();
  /** Whether the camera has arrived somewhere and the engine has not said yet how a car stands there. */
  private hasLanded = false;
  /** Whether the last place where the visitor stood is the hall. */
  private wasInTheHall = false;

  /**
   * Whether the visitor waits for the picture of the place where they are, or are going: from the start until the first
   * picture, and again when they go on to cars that have not come yet.
   */
  readonly waiting = this.state.waiting.asReadonly();

  /** How much has come of the files for which the visitor waits. Empty before the first number. */
  readonly progress = this.state.progress.asReadonly();

  /** Where the camera stands. Empty while it travels, and before the hall is loaded. */
  readonly arrived = this.state.arrived.asReadonly();

  /** True once the hall is loaded and has been on the screen. */
  readonly ready = this.state.ready.asReadonly();

  /**
   * Whether the picture of this place looks as it will stay: the car is detailed, and the light walls are as bright as
   * they get.
   */
  readonly complete = this.state.complete.asReadonly();

  /**
   * "lost" while the graphics card has dropped the picture and the engine gets it back, "gone" when there will be none
   * any more: the card does not bring it back, or the engine did not start or broke off. Still pictures stand in then.
   */
  readonly picture = this.state.picture.asReadonly();

  /** False when there is no 3D picture to wait for: this browser cannot draw one, or it is gone. */
  readonly canDraw = this.state.canDraw.asReadonly();

  readonly problems = this.state.problems.asReadonly();

  /** The files that did not load, and the engine if it did not. The visitor can try again. */
  readonly notLoaded = computed(() => this.problems().filter(isNotLoaded));

  /** Whether the hall is among them, without which there is no picture. */
  readonly failed = computed(() => this.notLoaded().some(isTheHall));

  /** How often the visitor has pressed "Try again". */
  readonly attempts = this.state.attempts.asReadonly();

  /** Whether the way in from the street is under way, from the click on the gate until the camera has landed. */
  readonly opening = this.state.opening.asReadonly();

  /**
   * Whether the page waits for the opening to end. When the hall did not load it does not, and the names of the cars
   * still lead to them.
   */
  readonly opens = computed(() => this.opening() && (this.ready() || !this.failed()));

  /** How often the visitor has skipped the opening. */
  readonly skips = this.state.skips.asReadonly();

  /**
   * Where the needle of the dial stands: 0 = doors, 1 = first bay, 2 = second bay, and 1.5 halfway between them.
   * It goes with the camera, also on its way to a car.
   */
  readonly hallPosition = this.state.hallPosition.asReadonly();

  /** The last step through the hall that a button asked for. Each press is a new one. */
  readonly step = this.state.step.asReadonly();

  /**
   * The step that the visitor asked for while there was no hall to walk through: it still loads, or the camera is on its
   * way back. It waits until they stand there.
   */
  readonly stepAhead = this.state.stepAhead.asReadonly();

  /** Whether it waits for the loading. That can take so long that the page says so. */
  readonly stepWaitsForTheHall = computed(() => this.stepAhead() !== null && !this.ready());

  /** What a click on the picture would open where the mouse is. */
  readonly pointed = this.state.pointed.asReadonly();

  /**
   * The gesture that the picture teaches now: the first of this place that the visitor has not used since they opened the
   * page. So there is never more than one, and a clock takes none from a slow reader.
   */
  readonly hint = computed<Gesture | null>(() => {
    const place = this.canDraw() ? this.arrived() : null;
    const learnt = this.state.learnt();
    return (place && LESSONS[place.at].find((gesture) => !learnt.has(gesture))) ?? null;
  });

  /** The level that the engine is on. */
  readonly quality = this.state.quality.asReadonly();

  /**
   * The level that somebody chose: the visitor in the menu "Settings", also on an earlier visit, or a developer in the
   * address or in the ?perf panel. On "auto" the engine chooses again. Empty: nobody has chosen, and it does so anyway.
   */
  readonly chosenQuality = this.state.chosenQuality.asReadonly();

  /**
   * The car shows it until this is empty again, and nothing keeps it. What the visitor makes of a car stands in the
   * BuildStore.
   */
  readonly tried = this.state.tried.asReadonly();

  /**
   * How the camera moves: it flies, or it cuts with a short fade. The visitor chooses it in the settings. Until then it
   * cuts for whoever asked the system for less motion.
   */
  readonly moveStyle = computed<'fly' | 'cut'>(() =>
    (this.preferences.glide() ?? !this.reducedMotion()) ? 'fly' : 'cut',
  );

  /** From where the car is seen, once the camera has arrived at it, and in which directions it goes no further. */
  readonly turned = this.state.turned.asReadonly();

  /** The steps by which a button turns or zooms the car, or pieces of one. Each of them counts, so they are events. */
  readonly turns = this.turnSteps.asObservable();

  /** How often the visitor has turned or zoomed a car themselves, by hand or with a button. A drag counts many times. */
  readonly ownTurns = this.state.ownTurns.asReadonly();

  /** Whether the buttons that turn a car are open beside its views. They stay so until the visitor closes them. */
  readonly padIsOpen = this.state.padIsOpen.asReadonly();

  /** The space that the parts of the page take over the picture: at each edge the most that one of them takes. */
  readonly covered = computed<CoveredArea>(() => {
    const areas = [...this.state.panels().values()];
    return {
      top: Math.max(0, ...areas.map(({ top }) => top)),
      right: Math.max(0, ...areas.map(({ right }) => right)),
      bottom: Math.max(0, ...areas.map(({ bottom }) => bottom)),
    };
  });

  // What the engine says.

  letWait(waits: boolean): void {
    this.state.waiting.set(waits);
  }

  showProgress(progress: EngineEvents['progress']): void {
    this.state.progress.set(progress);
  }

  /** The camera sets off to another place, or to another view of the same car. */
  depart(to: Destination): void {
    if (this.hint() === 'zoom' && carAt(to) !== carAt(this.arrived())) {
      // They have turned this car and go on. At the next one it would only be in the way.
      this.learn('zoom');
    }
    this.state.arrived.set(null);
    this.state.complete.set(false);
    this.state.turned.set(null);
  }

  arriveAt(place: Destination): void {
    this.hasLanded = true;
    this.state.arrived.set(place);
    this.state.ready.set(true);
    if (this.wasInTheHall && carAt(place)) {
      this.learn('view');
    }
    this.wasInTheHall = place.at === 'hall';
    const by = this.state.stepAhead();
    if (by) {
      this.state.stepAhead.set(null);
      this.state.step.set({ by });
    }
  }

  /** The picture looks as it will stay. */
  settle(): void {
    this.state.complete.set(true);
  }

  /**
   * How the car stands after an arrival, and after that how the visitor has turned or zoomed it. A turn of the wheel that
   * zooms no further out than the view changes nothing, and so it teaches nothing.
   */
  seeFrom(turned: EngineEvents['turned']): void {
    const before = this.state.turned();
    this.state.turned.set(turned);
    const zooms = turned.zoom !== before?.zoom;
    const turns =
      turned.azimuthDeg !== before?.azimuthDeg || turned.elevationDeg !== before.elevationDeg;
    if (!this.hasLanded && (zooms || turns)) {
      this.learn(zooms ? 'zoom' : 'turn');
      this.state.ownTurns.update((times) => times + 1);
    }
    this.hasLanded = false;
  }

  playOpening(stage: EngineEvents['opening']): void {
    this.state.opening.set(stage !== 'over');
    if (stage === 'playing') {
      // The hall is on the screen, although nobody has arrived yet.
      this.state.ready.set(true);
    }
  }

  /** In a flight the needle goes on alone. Only where the visitor stands in the hall is it a step of theirs. */
  moveNeedle(position: number): void {
    this.state.hallPosition.set(position);
    const from = this.arrived();
    if (from?.at === 'hall' && Math.abs(position - from.position) >= STEP) {
      this.learn('walk');
    }
  }

  /** The mouse points at something that a click opens, or no longer at anything. */
  pointAt(goal: Goal | null): void {
    this.state.pointed.set(goal);
  }

  drawOn({ level, reason }: EngineEvents['quality']): void {
    this.state.quality.set(level);
    if (reason === 'lost') {
      this.state.picture.set('there');
    }
  }

  /** The page says it itself when the engine did not come or broke off. */
  report(problem: Problem): void {
    this.state.problems.update((problems) => [...problems, problem]);
    if (problem.kind === 'context-lost' || problem.kind === 'context-gone') {
      this.state.picture.set(problem.kind === 'context-lost' ? 'lost' : 'gone');
      this.state.arrived.set(null);
    }
  }

  /** A file that had not come is here after all. */
  solve(file: string): void {
    this.state.problems.update((problems) =>
      problems.filter(
        (problem) => !(isNotLoaded(problem) && problem.detail.startsWith(`${file}: `)),
      ),
    );
  }

  /** There will be no 3D picture any more. */
  giveUp(): void {
    this.state.picture.set('gone');
  }

  /** An engine that draws nothing has taken the place of the real one. */
  drawNothing(): void {
    this.state.canDraw.set(false);
  }

  // What the visitor does, and what somebody tries.

  /**
   * One step through the hall: on to the next car, or back to the one before. The buttons show before the hall is there.
   * Whoever presses one then, and perhaps again because nothing happens, still means one step.
   */
  walk(by: 1 | -1): void {
    if (this.arrived()?.at === 'hall') {
      this.state.step.set({ by });
    } else {
      this.state.stepAhead.set(by);
    }
  }

  /** The visitor goes to a car or to the street, so a step that still waits for the hall is not wanted any more. */
  forgetStep(): void {
    this.state.stepAhead.set(null);
  }

  /** One step of a button that turns or zooms the car, or a share of one while it is held. */
  turn(step: { way: Turn; share: number }): void {
    this.turnSteps.next(step);
  }

  /** They have found another way to see the car from somewhere else: a view, or the buttons that turn and zoom it. */
  lookAround(): void {
    this.learn('turn', 'zoom');
  }

  openPad(): void {
    this.lookAround();
    this.state.padIsOpen.set(true);
  }

  closePad(): void {
    this.state.padIsOpen.set(false);
  }

  skipOpening(): void {
    this.state.skips.update((skips) => skips + 1);
  }

  chooseQuality(level: Quality | 'auto'): void {
    this.state.chosenQuality.set(level);
  }

  /** Empty: the car is again what the visitor has made of it. */
  tryOn(tried: Tried | null): void {
    this.state.tried.set(tried);
  }

  /** Whoever loads files watches "attempts" and then asks for the missing ones once more. */
  tryAgain(): void {
    this.state.problems.update((problems) => problems.filter((problem) => !isNotLoaded(problem)));
    this.state.attempts.update((attempts) => attempts + 1);
  }

  /** A panel says how much of the picture it takes now. */
  cover(panel: symbol, area: CoveredArea): void {
    this.state.panels.update((panels) => new Map(panels).set(panel, area));
  }

  /** A panel has gone. */
  uncover(panel: symbol): void {
    this.state.panels.update((panels) => {
      const left = new Map(panels);
      left.delete(panel);
      return left;
    });
  }

  /** Nobody needs to teach them these any more. */
  private learn(...gestures: Gesture[]): void {
    this.state.learnt.update((learnt) =>
      gestures.every((gesture) => learnt.has(gesture)) ? learnt : new Set([...learnt, ...gestures]),
    );
  }
}
