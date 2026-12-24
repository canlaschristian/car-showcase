import { Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { SceneStore } from '../../data/scene-store';

/**
 * The street before the hall at blue hour (section 1.1 of PLAN.md): one headline and one button. The button, and a click
 * on the gate in the picture, lead into the hall, and on that way the engine plays the opening.
 */
@Component({
  selector: 'app-entrance',
  imports: [RouterLink, Covers],
  template: `
    <div class="invitation" appCovers>
      <h1>Walk in, pick&nbsp;a&nbsp;car, make&nbsp;it&nbsp;yours.</h1>
      <a class="button main" routerLink="/hall">Open the hall</a>
    </div>
  `,
  styles: `
    /* On the dark forecourt, below the front of the hall. */
    :host {
      flex: 1;
      display: grid;
      align-content: end;
      justify-items: center;
    }

    .invitation {
      display: grid;
      gap: 1.25rem;
      justify-items: center;
      padding-bottom: 0.5rem;
      text-align: center;
    }

    h1 {
      max-width: 20ch;
      margin: 0;
      font-size: clamp(min(1.375rem, 10vw), 1rem + 1.3vw, 2.25rem);
      font-stretch: 125%;
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: 0.01em;
      text-wrap: balance;
    }

    a {
      padding: 0.75rem 1.5rem;
      font-size: 1rem;
    }

    @media (min-width: 40rem) {
      h1 {
        max-width: none;
      }
    }

    /* A phone on its side has no room for two rows below the front. */
    @media (max-height: 30rem) and (min-width: 30rem) {
      .invitation {
        grid-auto-flow: column;
        align-items: center;
      }

      h1 {
        max-width: none;
        font-size: clamp(1.0625rem, 3.2vw, 1.375rem);
      }

      a {
        padding: 0.5rem 1rem;
      }
    }
  `,
})
export class Entrance {
  constructor() {
    const scene = inject(SceneStore);
    scene.destination.set({ at: 'entrance' });
    // Whoever comes in from here starts in the doorway, wherever they left the hall.
    scene.standingInHall.set(0);
    inject(DestroyRef).onDestroy(() => scene.destination.set(null));
  }
}
