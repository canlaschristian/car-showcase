import { computed, Injectable, signal } from '@angular/core';
import { Destination, EngineEvents, Quality } from '../../showroom/contract';

export type Problem = EngineEvents['problem'];

/** What the page knows about the 3D picture. SceneBridge keeps it up to date, components read it. */
@Injectable({ providedIn: 'root' })
export class SceneStore {
  /**
   * Where the address says the visitor is. Empty on a page without the hall.
   * Compared by value, so an address that only repeats the place moves nothing.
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

  readonly quality = signal<Quality | null>(null);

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
