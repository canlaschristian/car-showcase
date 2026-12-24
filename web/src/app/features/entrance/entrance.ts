import { Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { SceneStore } from '../../data/scene-store';

/**
 * The street before the hall at blue hour (section 1.1 of PLAN.md): one headline, what is special here, one button, and
 * who made it. The button, and a click on the gate in the picture, lead into the hall, and on that way the engine plays
 * the opening.
 */
@Component({
  selector: 'app-entrance',
  imports: [RouterLink, Covers],
  template: `
    <div class="invitation" appCovers>
      <h1>Walk in, pick&nbsp;a&nbsp;car, make&nbsp;it&nbsp;yours.</h1>
      <p class="idea">
        Five cars stand in a 3D hall. Every paint, rim and price in it is a row in a database.
      </p>
      <a class="button main" routerLink="/hall">Open the hall</a>
      <p class="maker">
        Made by Christian Canlas, .NET and Angular developer.
        <a routerLink="/about">How it works</a>
      </p>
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
      gap: 1rem;
      justify-items: center;
      padding-bottom: 0.5rem;
      text-align: center;
      text-wrap: balance;
    }

    h1 {
      max-width: 20ch;
      margin: 0;
      font-size: clamp(min(1.375rem, 10vw), 1rem + 1.3vw, 2.25rem);
      font-stretch: 125%;
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: 0.01em;
    }

    p {
      margin: 0;
      line-height: 1.4;
    }

    .button {
      padding: 0.75rem 1.5rem;
      font-size: 1rem;
    }

    .maker {
      font-size: 0.875rem;
    }

    /* As high as a finger, without moving the line that it stands in. */
    .maker a {
      padding-block: 0.75rem;
    }

    @media (min-width: 40rem) {
      h1 {
        max-width: none;
      }
    }

    /* A phone on its side has no room for two rows below the front. */
    @media (max-height: 30rem) and (min-width: 30rem) {
      .invitation {
        grid-template-columns: auto auto;
        gap: 0.25rem 1.25rem;
        align-items: center;
      }

      h1 {
        max-width: none;
        font-size: clamp(1.0625rem, 3.2vw, 1.375rem);
      }

      .idea,
      .maker {
        grid-column: 1 / -1;
        font-size: 0.8125rem;
      }

      .button {
        grid-area: 1 / 2;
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
