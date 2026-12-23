import { Component, computed, DestroyRef, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HallDial } from '../../core/hall-dial';
import { keyForThePage } from '../../core/keys';
import { SceneStore } from '../../data/scene-store';
import { Visits } from '../../data/visits';

/**
 * The page of the hall. The picture itself is the canvas behind every page, so this page asks for it and shows the
 * dial along its bottom, whose names lead to the cars, and the way back to the street. While the opening plays there is
 * only the way to skip it.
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
    <app-hall-dial [class.later]="opens()" />
    @if (opens()) {
      <button type="button" class="button skip" aria-keyshortcuts="Escape" (click)="skip()">
        Skip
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

    /* They come when the camera has landed, and fade in. When an opening begins they are gone at once. */
    @media (prefers-reduced-motion: no-preference) {
      .outside,
      app-hall-dial {
        transition: opacity 0.6s;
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

  /** Whether the opening plays, or waits for the hall. If the hall did not load, the dial still leads to every car. */
  protected readonly opens = computed(
    () => this.scene.opening() && (this.scene.ready() || !this.scene.failed()),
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
