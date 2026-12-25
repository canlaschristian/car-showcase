import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HallDial } from '../../core/hall-dial';
import { keyForThePage } from '../../core/keys';
import { PageFocus } from '../../core/page-focus';
import { SceneStore } from '../../data/scene-store';
import { Visits } from '../../data/visits';

/**
 * The page of the hall. The picture itself is the canvas behind every page, so this page asks for it and shows the
 * dial along its bottom, whose names lead to the cars, and the way back to the street. A line says how to walk until
 * the visitor has taken the first step. While the opening plays there is only the way to skip it.
 */
@Component({
  selector: 'app-hall',
  imports: [HallDial, RouterLink],
  host: { '(window:keydown.escape)': 'escape($event)' },
  template: `
    <h1 class="for-screen-readers">The hall</h1>
    <a
      class="outside"
      [class.later]="opens()"
      routerLink="/"
      aria-label="Longhall, back to the street"
    >
      Longhall
    </a>
    @if (saysHowToWalk()) {
      <p class="how-to-walk">
        <span class="with-mouse">Scroll, drag or press <kbd>←</kbd>&ngsp;<kbd>→</kbd> to walk</span>
        <span class="with-finger">Swipe to walk through the hall</span>
      </p>
    }
    <app-hall-dial [class.later]="opens()" />
    @if (opens()) {
      <button
        #skipButton
        type="button"
        class="button skip"
        aria-keyshortcuts="Escape"
        (click)="skip()"
      >
        Skip the opening
      </button>
    }
  `,
  styles: `
    :host {
      flex: 1;
      display: grid;
      grid-template-rows: auto 1fr;
    }

    .outside {
      justify-self: start;
      padding: 0.25rem 0;
      font-size: 0.875rem;
      font-stretch: 125%;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-decoration-line: none;
      text-underline-offset: 0.25em;
    }

    @media (hover: hover) {
      .outside:hover {
        text-decoration-line: underline;
      }
    }

    app-hall-dial,
    .skip {
      grid-area: 2 / 1;
      align-self: end;
    }

    .skip {
      justify-self: end;
    }

    /* On the floor of the hall, above the dial. */
    .how-to-walk {
      grid-area: 2 / 1;
      place-self: end center;
      margin: 0 0 4rem;
      font-size: 0.875rem;
      text-align: center;
      text-wrap: balance;
    }

    /* On a phone on its side the first car stands there in its light. Beside its name the dial has room, because no
       other car has one there. */
    @media (max-width: 63.99rem) and (max-height: 32rem) and (orientation: landscape) {
      .how-to-walk {
        justify-self: end;
        margin: 0 0 1.1875rem 9rem;
      }
    }

    /* A phone at a zoom of 200% has no free floor, so there the line gets a ground of its own. */
    @media (max-width: 21.99rem) and (max-height: 21.99rem) {
      .how-to-walk {
        padding: 0 0.375rem;
        background: rgb(from var(--night) r g b / 78%);
      }
    }

    kbd {
      padding: 0 0.3125rem;
      border: 1px solid rgb(from var(--text) r g b / 60%);
      border-radius: 0.1875rem;
      font: inherit;
    }

    .with-mouse {
      display: none;
    }

    @media (hover: hover) {
      .with-mouse {
        display: inline;
      }

      .with-finger {
        display: none;
      }
    }

    /* They come when the camera has landed, and fade in. When an opening begins they are gone at once. */
    @media (prefers-reduced-motion: no-preference) {
      .outside,
      .how-to-walk,
      app-hall-dial {
        transition: opacity 0.6s;
      }

      @starting-style {
        .how-to-walk {
          opacity: 0;
        }
      }
    }

    .later {
      visibility: hidden;
      opacity: 0;
      transition: none;
    }
  `,
})
export class Hall {
  private readonly scene = inject(SceneStore);
  private readonly visits = inject(Visits);
  private readonly focus = inject(PageFocus);
  private readonly skipButton = viewChild<ElementRef<HTMLButtonElement>>('skipButton');

  /** Whether the opening plays, or waits for the hall. If the hall did not load, the dial still leads to every car. */
  protected readonly opens = computed(
    () => this.scene.opening() && (this.scene.ready() || !this.scene.failed()),
  );

  /** Once the visitor stands in the hall, and until they have taken a step: a clock would take it from slow readers. */
  protected readonly saysHowToWalk = computed(
    () => this.scene.arrived()?.at === 'hall' && !this.scene.walked(),
  );

  constructor() {
    // A visitor who comes back stands where they left the hall. The first time that is the doorway.
    const position = untracked(this.scene.standingInHall);
    this.scene.destination.set({ at: 'hall', position });
    effect(() => {
      // Whoever leaves while the hall loads, or in the middle of the opening, sees it from the start the next time.
      if (this.scene.arrived()?.at === 'hall') {
        this.visits.inTheHall();
      }
    });
    effect(() => {
      // This runs before "Skip" goes from the page, and the focus would go with it.
      const button = untracked(this.skipButton)?.nativeElement;
      if (!this.opens() && button && button === document.activeElement) {
        this.focus.toHeading();
      }
    });
    inject(DestroyRef).onDestroy(() => this.scene.destination.set(null));
  }

  protected skip(): void {
    this.scene.skips.update((skips) => skips + 1);
  }

  protected escape(event: Event): void {
    if (this.opens() && keyForThePage(event as KeyboardEvent)) {
      event.preventDefault();
      this.skip();
    }
  }
}
