import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

/** A car on the dial: its name, its place in the hall, and the address of its page. */
export interface DialStop {
  make: string;
  model: string;
  year: number;
  /** 1 is the first bay, as the hall positions count. */
  position: number;
  link: readonly string[];
}

/** The mark glides, so its place is a number with a part. This is precise enough for a screen of 4,000 pixels. */
const inPercent = (share: number) => `${Math.round(share * 10_000) / 100}%`;

/**
 * The dial along the bottom of the hall: the cars in the order of their bays, with a mark that
 * goes along with the visitor, and a button at each end for one step. Each name leads to its car. Where five names do
 * not fit beside each other, each car has a piece of the line. A row above it names the car ahead, or the one whose piece
 * is under the mouse or has the keyboard.
 */
@Component({
  selector: 'app-dial',
  imports: [RouterLink, Icon],
  template: `
    <nav aria-label="Cars in the hall">
      <!-- At the ends of the hall a button keeps its place with nothing to do, so that it keeps the focus. -->
      <button
        type="button"
        class="button icon"
        aria-label="Walk back"
        title="Walk back"
        [attr.aria-disabled]="atTheDoors() || null"
        (click)="step(-1)"
      >
        <app-icon name="left" />
      </button>
      <div class="line" [style.--places]="end()">
        <ol>
          @for (stop of stops(); track stop.position) {
            <li [style.grid-column]="stop.position">
              <a [routerLink]="stop.link" [attr.aria-current]="stop === ahead() ? 'true' : null">
                <span class="words"
                  ><span class="make">{{ stop.make }}</span
                  >&ngsp;<span class="model">{{ stop.model }}</span
                  >&ngsp;<span class="year">{{ stop.year }}</span></span
                >
              </a>
            </li>
          }
        </ol>
        <!-- At the doors the mark stands before the line, and nothing shows of it. -->
        <span class="track" aria-hidden="true"
          ><span class="here" [style.transform]="mark()"></span
        ></span>
      </div>
      <button
        type="button"
        class="button icon"
        aria-label="Walk on"
        title="Walk on"
        [attr.aria-disabled]="atTheEnd() || null"
        (click)="step(1)"
      >
        <app-icon name="right" />
      </button>
    </nav>
  `,
  styleUrl: './dial.scss',
})
export class Dial {
  readonly stops = input.required<readonly DialStop[]>();
  /** Where the visitor is: 0 at the doors, 1 at the first bay. */
  readonly position = input.required<number>();
  /** One step on, or one back. */
  readonly walk = output<1 | -1>();

  /** The last car stands at the right end of the dial. */
  protected readonly end = computed(() =>
    Math.max(1, ...this.stops().map(({ position }) => position)),
  );
  /** Halfway to the next place the visitor is on their way there. */
  private readonly nearest = computed(() => Math.round(this.position()));
  protected readonly atTheDoors = computed(() => this.nearest() <= 0);
  protected readonly atTheEnd = computed(() => this.nearest() >= this.end());

  protected readonly ahead = computed(
    () => this.stops().find(({ position }) => position === this.nearest()) ?? null,
  );

  /** It is as wide as the piece of a car, so its own width is one step. */
  protected readonly mark = computed(
    () => `translateX(${inPercent(Math.min(this.position(), this.end()) - 1)})`,
  );

  protected step(by: 1 | -1): void {
    if (by === 1 ? !this.atTheEnd() : !this.atTheDoors()) {
      this.walk.emit(by);
    }
  }
}
