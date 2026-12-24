import { Component, computed, effect, input, signal, untracked } from '@angular/core';

/**
 * A number that rolls up from nought, as on an odometer: each wheel turns to its digit, and each wheel to the right
 * turns once more than the one before. The last digit is in the accent colour (section 2.3 of PLAN.md).
 */
@Component({
  selector: 'app-rolling-counter',
  template: `
    <span class="wheels" aria-hidden="true">
      @for (wheel of wheels(); track $index; let last = $last) {
        <span class="wheel" [class.last]="last">
          <span
            class="strip"
            [class.rolling]="rolled() && !instant()"
            [style.transform]="'translateY(' + (rolled() ? -wheel.turn : 0) + 'em)'"
          >
            @for (digit of wheel.digits; track $index) {
              <span>{{ digit }}</span>
            }
          </span>
        </span>
      }
    </span>
    <span class="unit" aria-hidden="true">{{ unit() }}</span>
    <span class="for-screen-readers">{{ value() }} {{ unit() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: baseline;
      gap: 0.375rem;
    }

    .wheels {
      display: inline-flex;
    }

    /* Every wheel holds all ten digits, so each is as wide as the widest of them, and none is cut. The typeface has
       digits of one width too, but their nought has a slash. */
    .wheel {
      display: inline-block;
      height: 1em;
      overflow: hidden;
      line-height: 1;
    }

    .strip {
      display: flex;
      flex-direction: column;
    }

    /* One em high whatever the line height, because the strip turns by ems. */
    .strip > span {
      display: grid;
      height: 1em;
      place-content: center;
    }

    /* Starts fast and lands softly, as the camera does. */
    .rolling {
      transition: transform 1.1s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .last {
      color: var(--accent);
    }

    /* The high contrast mode of Windows lays a plate under every word. Those under the hidden digits would cover the
       foot of the digit that shows. */
    @media (forced-colors: active) {
      .wheels,
      .last {
        color: CanvasText;
        forced-color-adjust: none;
      }
    }

    .unit {
      color: var(--muted);
      font-size: 1rem;
      font-stretch: 100%;
      font-weight: 500;
    }
  `,
})
export class RollingCounter {
  readonly value = input.required<number>();
  readonly unit = input('');
  /** Shows the number at once, for a visitor who asked for less motion. */
  readonly instant = input(false);

  /** Each wheel: the digits on its strip, and how far it turns to show its own. */
  protected readonly wheels = computed(() => {
    const digits = String(Math.round(this.value())).split('').map(Number);
    return digits.map((digit, place) => ({
      digits: Array.from({ length: (place + 1) * 10 }, (_, k) => k % 10),
      turn: place * 10 + digit,
    }));
  });

  /** False while the wheels show noughts, before they roll. */
  protected readonly rolled = signal(false);

  constructor() {
    effect((onCleanup) => {
      this.value();
      if (untracked(this.instant)) {
        this.rolled.set(true);
        return;
      }
      this.rolled.set(false);
      // One frame shows the noughts, the next starts the roll from them.
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => this.rolled.set(true));
      });
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}
