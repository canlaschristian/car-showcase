import {
  Component,
  computed,
  contentChild,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

/** A finger that moves less than this on the handle taps it, in CSS pixels. */
const TAP_PX = 6;
/** A pull that goes so far folds the sheet or opens it. A shorter one goes back. */
const ENOUGH_PX = 40;
const GLIDE: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

/** How high the sheet is with its list folded away, and how high at most. */
interface Limits {
  low: number;
  high: number;
}

/**
 * A panel along the bottom of an upright phone (section 2.2 of PLAN.md). With its handle the visitor folds the list
 * away, so that the picture gets the room, and brings it back: with a tap, a pull or the keyboard. On every other
 * screen the parts of the panel lie where the page puts them, as if this element were not there.
 *
 * The page marks the list in it with `#list`, and keeps the space above the open sheet free with a padding around it.
 * The list must be able to shrink to nothing, so it has no padding above or below: the sheet cuts nothing off, because
 * something may lie above it that belongs to its panel, such as the card of a save.
 */
@Component({
  selector: 'app-sheet',
  template: `
    <button
      type="button"
      class="handle"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="!folded()"
      (click)="tap($event)"
      (pointerdown)="take($event)"
      (pointermove)="pull($event)"
      (pointerup)="letGo($event)"
      (pointercancel)="letGo($event)"
    ></button>
    <ng-content />
  `,
  host: {
    '[class.folded]': 'folded()',
    '[class.moving]': 'moving()',
    '[style.height.px]': 'pulledTo()',
  },
  styles: `
    :host {
      display: contents;
    }

    .handle {
      display: none;
    }

    @media (max-width: 47.99rem) and (orientation: portrait), (max-width: 29.99rem) {
      :host {
        position: relative;
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        box-sizing: border-box;
        border-top: 1px solid rgb(from var(--lines) r g b / 60%);
        background: rgb(from var(--panel) r g b / 90%);
        pointer-events: auto;
      }

      :host(.folded),
      :host(.moving) {
        flex: none;
      }

      .handle {
        position: relative;
        display: block;
        flex: none;
        height: 1.25rem;
        padding: 0;
        border: 0;
        background: none;
        cursor: grab;
        /* A finger on it pulls the sheet, and not the page. */
        touch-action: none;
      }

      /* A border and no ground, because the high contrast mode of Windows draws only borders. */
      .handle::before {
        position: absolute;
        top: 0.5rem;
        left: calc(50% - 1.25rem);
        width: 2.5rem;
        border-top: 3px solid var(--lines);
        content: '';
      }

      /* It reaches over the edge of the sheet, where a thumb looks for it. */
      .handle::after {
        position: absolute;
        inset: -0.75rem 0 0;
        content: '';
      }

      .handle:focus-visible {
        outline-offset: -2px;
      }
    }
  `,
})
export class Sheet {
  /** What a screen reader calls the list that the handle folds away. */
  readonly label = input.required<string>();
  /** For a visitor who asked for less motion: it goes to its new height at once. */
  readonly instant = input(false);

  private readonly list = contentChild.required<unknown, ElementRef<HTMLElement>>('list', {
    read: ElementRef,
  });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly folded = signal(false);
  /** The height that the finger gives it now. Empty while nobody pulls. */
  protected readonly pulledTo = signal<number | null>(null);
  private readonly glide = signal<Animation | null>(null);
  /** While it moves, its list shows, however little of it. */
  protected readonly moving = computed(() => this.pulledTo() !== null || this.glide() !== null);

  /** Where the finger took the handle, and how high the sheet was then. */
  private hold: ({ y: number; height: number } & Limits) | null = null;
  /** Whether the last press was a pull. A browser sends a click after one with the mouse. */
  private pulled = false;

  protected take(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pulled = false;
    const height = this.heightNow();
    this.hold = { y: event.clientY, height, ...this.limits() };
    if (this.glide()) {
      // It stands still under the finger that takes it on its way.
      this.endGlide();
      this.pulledTo.set(height);
    }
  }

  protected pull(event: PointerEvent): void {
    if (!this.hold) {
      return;
    }
    const up = this.hold.y - event.clientY;
    if (this.pulled || Math.abs(up) >= TAP_PX) {
      const { height, low, high } = this.hold;
      this.pulled = true;
      this.pulledTo.set(Math.min(high, Math.max(low, height + up)));
    }
  }

  protected letGo(event: PointerEvent): void {
    const { hold } = this;
    const height = this.pulledTo();
    this.hold = null;
    if (!hold || height === null) {
      return;
    }
    const up = hold.y - event.clientY;
    const enough = event.type === 'pointerup' && Math.abs(up) >= ENOUGH_PX;
    this.pulledTo.set(null);
    this.goTo(enough ? up < 0 : this.folded(), height, hold);
  }

  protected tap(event: MouseEvent): void {
    // A key presses the handle too, and that click has no count.
    if (this.pulled && event.detail > 0) {
      return;
    }
    this.goTo(!this.folded(), this.heightNow(), this.limits());
  }

  /** Folds or opens the sheet, which glides there from the height that it has now. */
  private goTo(folded: boolean, from: number, { low, high }: Limits): void {
    const to = folded ? low : high;
    this.endGlide();
    this.folded.set(folded);
    if (this.instant() || from === to) {
      return;
    }
    const glide = this.element.animate({ height: [`${from}px`, `${to}px`] }, GLIDE);
    this.glide.set(glide);
    const over = () => {
      // Another tap may have sent it back meanwhile.
      if (this.glide() === glide) {
        this.glide.set(null);
      }
    };
    glide.finished.then(over, over);
  }

  /** A glide that nobody ends goes on, and its height wins over every other. */
  private endGlide(): void {
    const glide = this.glide();
    this.glide.set(null);
    glide?.cancel();
  }

  private heightNow(): number {
    return this.element.getBoundingClientRect().height;
  }

  private limits(): Limits {
    const { height, bottom } = this.element.getBoundingClientRect();
    const around = this.element.parentElement!;
    const top =
      around.getBoundingClientRect().top + parseFloat(getComputedStyle(around).paddingTop);
    return {
      low: height - this.list().nativeElement.getBoundingClientRect().height,
      high: Math.max(height, bottom - top),
    };
  }
}
