import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent, merge } from 'rxjs';
import { Goal } from '../../showroom/contract';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';

/** So far from the mouse, in CSS pixels, that its hand hides nothing of the words. */
const GAP = 16;

/** Where the label begins beside the mouse: after it, or before it where the window ends. Its letters keep to whole pixels. */
const beside = (mouse: number, size: number, room: number) =>
  Math.round(mouse + GAP + size > room ? mouse - GAP - size : mouse + GAP);

/**
 * A few words that go with the mouse over the picture and say what a click opens there, such as "View BMW M3". The hand
 * of the mouse says only that something opens. A finger has no such moment, so the hint in the hall tells it (ui/hint.ts),
 * and for the keyboard and a screen reader the names on the dial are links.
 */
@Component({
  selector: 'app-pointer-label',
  // What comes under the mouse has to go again without moving it (WCAG 1.4.13).
  host: { 'aria-hidden': 'true', '(window:keydown.escape)': 'dismissed.set(scene.pointed())' },
  template: `
    @if (goal(); as goal) {
      <span
        ><b>{{ goal.does }}</b> {{ goal.what }}</span
      >
    }
  `,
  styles: `
    /* It moves with every move of the mouse, so it has a layer of its own, and nothing around it is painted again. */
    :host {
      position: fixed;
      z-index: 2;
      top: 0;
      left: 0;
      pointer-events: none;
      will-change: translate;
    }

    /* White, as every sign for where the visitor is. */
    span {
      display: block;
      padding: 0.25rem 0.625rem;
      border: 1px solid var(--text);
      border-radius: 1rem;
      background: var(--text);
      color: var(--night);
      font-size: var(--type-small);
      font-weight: 500;
      line-height: 1.4;
      white-space: nowrap;
    }

    b {
      font-weight: 750;
    }

    @media (prefers-reduced-motion: no-preference) {
      span {
        transition: opacity 0.15s;
      }

      @starting-style {
        span {
          opacity: 0;
        }
      }
    }
  `,
})
export class PointerLabel {
  protected readonly scene = inject(SceneStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly window = inject(DOCUMENT).defaultView!;
  private mouse = { x: 0, y: 0 };
  private size = { width: 0, height: 0 };

  /** What the visitor wants to read nothing more about. */
  protected readonly dismissed = signal<Goal | null>(null);

  /** Compared by its words. A click takes them away and brings them back, and that changes nothing here. */
  protected readonly goal = computed(
    () => {
      const goal = this.scene.pointed();
      if (!goal || goal === this.dismissed()) {
        return null;
      }
      if (goal.thing === 'doors') {
        return { does: 'Open', what: 'the hall' };
      }
      const car = this.catalogue.bays().find(({ car }) => car.slug === goal.slug)?.car;
      return car ? { does: 'View', what: `${car.make} ${car.model}` } : null;
    },
    { equal: (one, other) => one?.what === other?.what },
  );

  constructor() {
    // The page draws nothing anew for it: only the label moves. A mouse at rest is over something before it moves.
    merge(
      fromEvent<PointerEvent>(this.window, 'pointermove'),
      fromEvent<PointerEvent>(this.window, 'pointerover'),
    )
      .pipe(
        filter(({ pointerType }) => pointerType !== 'touch'),
        takeUntilDestroyed(),
      )
      .subscribe(({ clientX, clientY }) => {
        this.mouse = { x: clientX, y: clientY };
        this.follow();
      });
    afterRenderEffect({
      // As large as its words are now. When they go, often the whole page changes, and nobody needs their size.
      earlyRead: () => (this.goal() ? this.element.getBoundingClientRect() : this.size),
      write: (size) => {
        this.size = size();
        this.follow();
      },
    });
  }

  private follow(): void {
    if (this.goal()) {
      const { x, y } = this.mouse;
      const { width, height } = this.size;
      const { innerWidth, innerHeight } = this.window;
      this.element.style.translate = `${beside(x, width, innerWidth)}px ${beside(y, height, innerHeight)}px`;
    }
  }
}
