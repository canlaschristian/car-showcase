import { computed, Injectable, signal } from '@angular/core';
import { Destination, EngineEvents, OptionEffect, Quality } from '../../showroom/contract';

export type Problem = EngineEvents['problem'];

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

  /** How much of the files has arrived. Empty before the first number. */
  readonly progress = signal<EngineEvents['progress'] | null>(null);

  /** Where the camera stands. Empty while it travels, and before the hall is loaded. */
  readonly arrived = signal<Destination | null>(null);

  /** True from the first arrival on: the hall is loaded and on the screen. */
  readonly ready = signal(false);

  /** 0 = doors, 1 = first bay, 2 = second bay. 1.5 lies halfway between them. */
  readonly hallPosition = signal(0);

  /** The level that the engine is on. */
  readonly quality = signal<Quality | null>(null);

  /** The level that was chosen in the ?perf panel. Empty: the engine keeps the level that it started on. */
  readonly chosenQuality = signal<Quality | null>(null);

  /**
   * The options that the ?perf panel tries on a car, such as a test paint: all effects that the car shows then.
   * From milestone 7 on, the BuildStore holds what the visitor chooses.
   */
  readonly tried = signal<{ slug: string; effects: readonly OptionEffect[] } | null>(null);
  /** A name that the ?perf panel tries on the light wall of a car, such as the widest that a wall must hold. */
  readonly triedWallText = signal<{ slug: string; text: string } | null>(null);
  /**
   * Whether the ?perf panel lit the light walls or faded them down. Empty: as the engine decides, which lights
   * them in the hall (section 2.4 of PLAN.md).
   */
  readonly wallsLit = signal<boolean | null>(null);

  /** True when the engine was started to measure its frames, as "?perf" asks: then the panel shows them. */
  readonly measuring = signal(false);

  /** What the frames of the last second cost. Only while the engine measures them for the ?perf panel. */
  readonly measured = signal<EngineEvents['measured'] | null>(null);

  readonly problems = signal<readonly Problem[]>([]);

  /** False when this browser cannot draw 3D. */
  readonly canDraw = signal(true);

  /** How often the visitor has pressed "Try again". */
  readonly attempts = signal(0);

  /** A file did not load. The visitor can try again. */
  readonly failed = computed(() => this.problems().some(({ kind }) => kind === 'model-failed'));

  report(problem: Problem): void {
    this.problems.update((problems) => [...problems, problem]);
  }

  /** Whoever loads files watches "attempts" and then asks for the missing ones once more. */
  tryAgain(): void {
    this.problems.update((problems) => problems.filter(({ kind }) => kind !== 'model-failed'));
    this.attempts.update((attempts) => attempts + 1);
  }
}
