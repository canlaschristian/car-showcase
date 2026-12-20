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
      gap: 0.3em;
      font-variant-numeric: tabular-nums;
    }

    .wheels {
      display: inline-flex;
    }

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

    /* Starts fast and lands softly, as the camera does. */
    .rolling {
      transition: transform 1.1s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .last {
      color: var(--accent);
    }

    .unit {
      color: var(--muted);
      font-size: 0.45em;
      letter-spacing: 0.08em;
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
