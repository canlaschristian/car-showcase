import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { NotFound } from '../../core/not-found';
import { SharedCar } from '../../core/shared-car';
import { isWaiting } from '../../data/ask-until-answered';
import { SceneStore } from '../../data/scene-store';
import { nextMonth } from '../../ui/day';

/** Two sentences each: what happens, and what that means for the visitor. */
const WAITS = {
  asking: ['Fetching it now.', 'This usually takes a second.'],
  asleep: [
    'It is stored in a database that sleeps when nobody needs it, and is waking up now.',
    'That takes one to two minutes. The car opens by itself.',
  ],
  silent: ['The database does not answer yet. Trying again.', 'The car opens by itself.'],
} as const;

/** The long link holds all choices itself. */
const LONG_LINK = 'sk the sender for the long link. It works without the database.';

/**
 * The page of a short link, "/b/7kq2m9xt". The database that knows which car it is may have to wake up first. So this
 * page says in the middle of the hall what is coming and how long that takes, and lets the visitor look around
 * meanwhile. Then the car opens by itself, with all its options and under its long address.
 */
@Component({
  selector: 'app-saved-build',
  imports: [RouterLink, NotFound],
  host: { '[class.waits]': '!missing()' },
  template: `
    @if (missing(); as missing) {
      <app-not-found>{{ missing }}</app-not-found>
    } @else {
      <section aria-labelledby="made-for-you">
        <h1 id="made-for-you">Somebody made a car for you</h1>
        <div aria-live="polite">
          <p>{{ words()[0] }}</p>
          @if (waits()) {
            <div class="time" [style.--since]="since()"></div>
          }
          <p class="more">{{ words()[1] }}</p>
        </div>
        <div class="ways">
          @if (gaveUp() || hasTriedAgain()) {
            <!-- Not disabled, so that it keeps the focus after a press, but marked as having nothing to do. -->
            <button
              type="button"
              class="button main"
              [attr.aria-disabled]="!gaveUp() || null"
              (click)="tryAgain()"
            >
              Try again
            </button>
          }
          <a class="button" routerLink="/hall" queryParamsHandling="merge"
            >Look around the hall{{ waits() ? ' meanwhile' : '' }}</a
          >
        </div>
      </section>
    }
    <!-- It is always there, so that a screen reader also reads out that the wait has ended with nothing. -->
    <p class="for-screen-readers" aria-live="polite">{{ missing() }}</p>
  `,
  styleUrl: './saved-build.scss',
})
export class SavedBuild {
  private readonly car = inject(SharedCar);
  private readonly scene = inject(SceneStore);

  /** The share code, from the address. */
  readonly code = input.required<string>();

  protected readonly waits = computed(() => isWaiting({ state: this.car.state() ?? 'asking' }));
  protected readonly gaveUp = computed(() => this.car.state() === 'gave-up');
  protected readonly hasTriedAgain = signal(false);

  protected readonly words = computed<readonly [string, string]>(() => {
    switch (this.car.state()) {
      case 'waking':
      case 'database-waking':
        return WAITS.asleep;
      case 'unreachable':
        return WAITS.silent;
      case 'used-up':
        return [
          `The database that keeps it is closed until ${nextMonth()}, because its free month is used up.`,
          `A${LONG_LINK}`,
        ];
      case 'gave-up':
        return ['The database does not answer.', `You can also a${LONG_LINK}`];
      default:
        return WAITS.asking;
    }
  });

  /** For how long the car has been on its way when the visitor comes to this page. The bar goes on from there. */
  protected readonly since = computed(
    () => `${Math.floor((Date.now() - (this.car.since() ?? Date.now())) / 1000)}s`,
  );

  /** Why the link leads nowhere. Empty while it may lead somewhere. */
  protected readonly missing = computed(() => {
    switch (this.car.state()) {
      case 'unknown':
        return 'There is no car behind this link';
      case 'car-gone':
        return 'The car behind this link is no longer in the showroom';
      default:
        return '';
    }
  });

  constructor() {
    const title = inject(Title);
    // The first of them, so that the others see the car of this link and none that has come before.
    effect(() => {
      const code = this.code();
      untracked(() => this.car.ask(code));
    });
    effect(() => {
      const isMissing = this.missing() !== '';
      this.scene.destination.set(
        isMissing ? null : { at: 'hall', position: untracked(this.scene.standingInHall) },
      );
      if (isMissing) {
        title.setTitle('No such car · Longhall');
      }
    });
    effect(() => {
      if (this.car.state() === 'here') {
        untracked(() => void this.car.open());
      }
    });
    inject(DestroyRef).onDestroy(() => this.scene.destination.set(null));
  }

  protected tryAgain(): void {
    if (this.gaveUp()) {
      this.hasTriedAgain.set(true);
      this.car.askAgain();
    }
  }
}
