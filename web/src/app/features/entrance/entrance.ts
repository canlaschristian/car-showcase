import { Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { PictureScreen } from '../../core/picture-screen';
import { SceneStore } from '../../data/scene-store';
import { LoadingScreen } from '../../ui/loading-screen';

/**
 * The street before the hall at blue hour (section 1.1 of PLAN.md): one headline, what is special here, one button, and
 * who made it. The button, and a click on the gate in the picture, lead into the hall, and on that way the engine plays
 * the opening.
 */
@Component({
  selector: 'app-entrance',
  imports: [RouterLink, Covers, LoadingScreen],
  template: `
    <div class="invitation" appCovers>
      <h1>Walk in, pick&nbsp;a&nbsp;car, make&nbsp;it&nbsp;yours.</h1>
      <p class="idea">
        Five cars stand in a 3D hall. Every paint, rim and price in it is a row in a database.
      </p>
      <div class="way-in">
        <a class="button main" routerLink="/hall">Open the hall</a>
        @if (screen() === 'loading') {
          <app-loading-screen [progress]="scene.progress()" />
        }
      </div>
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
      position: relative;
      display: grid;
      gap: 1rem;
      justify-items: center;
      padding-bottom: 0.5rem;
      text-align: center;
      text-wrap: balance;
      /* Its shade lies behind the words and before the picture. */
      isolation: isolate;
    }

    /* The forecourt ends at a straight line, which would run through the words, or above them on an upright phone. So a
       shade goes with the words in every window, as black as the picture beyond that line. It begins at the foot of the
       front: right above the words, and higher where the front is as wide as the window and stands in the middle. */
    .invitation::before {
      --begin: max(clamp(1.25rem, 8dvh, 6rem), 50dvh - 31vw - 9rem);
      --fade: min(var(--begin), 12vw);

      position: absolute;
      z-index: -1;
      inset: calc(-1 * var(--begin)) calc(50% - 50vw) 0;
      background: linear-gradient(
        transparent,
        rgb(0 0 0 / 40%) calc(0.5 * var(--fade)),
        rgb(0 0 0 / 92%) var(--fade)
      );
      content: '';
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

    /* The loading bar lies in the space below the button, so nothing moves when it comes and goes. */
    .way-in {
      position: relative;
      display: grid;
      justify-items: center;
      margin-bottom: 1.25rem;
    }

    app-loading-screen {
      position: absolute;
      top: calc(100% + 0.5rem);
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

    /* On a phone whose page somebody has made twice as large the words under the bar take two lines. */
    @media (max-width: 17rem) {
      .way-in {
        margin-bottom: 2.25rem;
      }
    }

    @media (min-width: 40rem) {
      h1 {
        max-width: none;
      }
    }

    /* A phone on its side has no room for two rows below the front. */
    @media (max-height: 32rem) and (min-width: 30rem) {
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

      .way-in {
        grid-area: 1 / 2;
        margin: 0;
      }

      .button {
        padding: 0.5rem 1rem;
      }

      /* There is room for the bar, but not for its words. */
      app-loading-screen {
        --loading-words: none;

        top: calc(100% + 0.25rem);
        width: 100%;
      }
    }
  `,
})
export class Entrance {
  protected readonly scene = inject(SceneStore);
  protected readonly screen = inject(PictureScreen).shows;

  constructor() {
    this.scene.destination.set({ at: 'entrance' });
    // Whoever comes in from here starts in the doorway, wherever they left the hall.
    this.scene.standingInHall.set(0);
    inject(DestroyRef).onDestroy(() => this.scene.destination.set(null));
  }
}
