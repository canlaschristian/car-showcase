import { Component, DestroyRef, inject, input, output } from '@angular/core';
import { Turn } from '../../showroom/contract';
import { Icon, IconName } from './icon';

/** Where a button turns the car, and how much of a whole step it takes. */
export interface TurnStep {
  way: Turn;
  share: number;
}

const BUTTONS: readonly { way: Turn; label: string; icon: IconName }[] = [
  { way: 'left', label: 'Turn left', icon: 'turn-left' },
  { way: 'right', label: 'Turn right', icon: 'turn-right' },
  { way: 'higher', label: 'Look from higher', icon: 'higher' },
  { way: 'lower', label: 'Look from lower', icon: 'lower' },
  { way: 'closer', label: 'Come closer', icon: 'closer' },
  { way: 'farther', label: 'Go back', icon: 'farther' },
];

/** On many keyboards + is = with the shift key. */
const KEYS: Readonly<Record<string, Turn>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'higher',
  ArrowDown: 'lower',
  '+': 'closer',
  '=': 'closer',
  '-': 'farther',
};

/** A press that lasts longer than this holds the button, in ms, and then it takes so many steps a second. */
const HOLD_MS = 400;
const STEPS_A_SECOND = 3;

/**
 * Six buttons that turn and zoom a car, for whoever cannot drag, scroll or spread two fingers (WCAG 2.1.1 and 2.5.7). A
 * press is one step, and a button or a key that is held goes on evenly. While one of them has the focus, the arrow keys
 * turn too, and + and - zoom.
 */
@Component({
  selector: 'app-turn-pad',
  imports: [Icon],
  template: `
    <div role="group" aria-label="Turn and zoom the car">
      @for (button of buttons; track button.way) {
        <!-- At an end it keeps its place with nothing to do, so that it keeps the focus. -->
        <button
          type="button"
          class="button icon"
          [attr.aria-label]="button.label"
          [title]="button.label"
          [attr.aria-disabled]="ends().includes(button.way) || null"
          (pointerdown)="pointerDown(button.way, $event)"
          (pointerup)="letGo()"
          (pointercancel)="letGo()"
          (pointerleave)="letGo()"
          (click)="press(button.way, $event)"
          (keydown)="keyDown(button.way, $event)"
          (keyup)="keyUp($event)"
        >
          <app-icon [name]="button.icon" />
        </button>
      }
    </div>
  `,
  styleUrl: './turn-pad.scss',
  host: {
    '(focusout)': 'letGo()',
    '(window:blur)': 'letGo()',
    // A finger that rests on a button holds it.
    '(contextmenu)': '$event.preventDefault()',
  },
})
export class TurnPad {
  /** The directions in which the car goes no further. */
  readonly ends = input<readonly Turn[]>([]);
  readonly turn = output<TurnStep>();
  /** Escape was pressed on one of them. */
  readonly leave = output<void>();

  protected readonly buttons = BUTTONS;
  private timer?: ReturnType<typeof setTimeout>;
  private frame?: number;
  /** Whether the press has gone on for so long that its own end is no step any more. */
  private wentOn = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.letGo());
  }

  protected pointerDown(way: Turn, { button }: PointerEvent): void {
    if (button === 0) {
      this.hold(way);
    }
  }

  /** The browser sends a click also at the end of a long press. That of a key or a voice comes without a count. */
  protected press(way: Turn, { detail }: MouseEvent): void {
    if (this.wentOn && detail > 0) {
      this.wentOn = false;
    } else {
      this.step(way, 1);
    }
  }

  protected keyDown(way: Turn, event: KeyboardEvent): void {
    // With one of these it is the browser's, as in Ctrl and + for a larger page.
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const wayOfKey = KEYS[event.key];
    if (event.key === 'Escape') {
      event.preventDefault();
      this.leave.emit();
    } else if (wayOfKey) {
      event.preventDefault();
      if (!event.repeat) {
        this.step(wayOfKey, 1);
        this.hold(wayOfKey);
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (event.repeat) {
        // For a held Enter the browser would send one click after the other, faster than a car should turn.
        event.preventDefault();
      } else {
        this.hold(way);
      }
    }
  }

  protected keyUp(event: KeyboardEvent): void {
    if (event.key === ' ' && this.wentOn) {
      // Here the browser would send the click of the space bar.
      event.preventDefault();
    }
    this.letGo();
  }

  protected letGo(): void {
    clearTimeout(this.timer);
    if (this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
  }

  private hold(way: Turn): void {
    this.letGo();
    this.wentOn = false;
    this.timer = setTimeout(() => {
      this.wentOn = true;
      this.goOn(way, performance.now());
    }, HOLD_MS);
  }

  /** A piece with every picture, as long as the time since the one before. Whole steps would come in jerks. */
  private goOn(way: Turn, before: number): void {
    this.frame = requestAnimationFrame(() => {
      const now = performance.now();
      this.step(way, ((now - before) / 1000) * STEPS_A_SECOND);
      this.goOn(way, now);
    });
  }

  private step(way: Turn, share: number): void {
    if (!this.ends().includes(way)) {
      this.turn.emit({ way, share });
    }
  }
}
