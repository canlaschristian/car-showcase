import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Bench } from './core/bench';
import { PerfPanel } from './core/perf-panel';
import { ShowroomCanvas } from './core/showroom-canvas';
import { BuildStore } from './data/build-store';
import { CatalogueStore } from './data/catalogue-store';
import { PAGE_COMMIT } from './data/page-commit';
import { SceneStore } from './data/scene-store';

/** The frame around every page. */
@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet, ShowroomCanvas, PerfPanel, Bench],
  host: { '[class.over-hall]': 'scene.destination() !== null' },
  template: `
    <app-showroom-canvas />
    <div class="light-strip"></div>
    <main>
      @if (catalogue.state() === 'failed') {
        <p role="alert">
          The cars did not load.
          <button type="button" class="button" (click)="catalogue.reload()">Try again</button>
        </p>
      }
      <p class="for-screen-readers" aria-live="polite">{{ arrived() }}</p>
      <router-outlet />
    </main>
    <footer>
      <p>
        Longhall is a non-commercial portfolio project. It is not affiliated with or endorsed by any
        car maker. Names only identify the cars. Prices are invented. Complaints: the
        <a href="https://github.com/canlaschristian/car-showcase/issues">Issues page</a> of the
        repository.
      </p>
      @for (credit of catalogue.sharedCredits(); track credit.sourceUrl) {
        <p class="credit">
          3D model: <a [href]="credit.sourceUrl">{{ credit.title }}</a> by {{ credit.author }},
          <a [href]="credit.licenceUrl">{{ credit.licence.replaceAll('-', ' ') }}</a>.
          {{ credit.changesMade }}
        </p>
      }
      <p><a routerLink="/credits">Credits</a> · Commit {{ commit }}</p>
    </footer>
    @if (scene.measuring() && scene.destination()) {
      <app-perf-panel />
    }
    <!-- It outlives the pages, because its tour leads from one to the next. A file of its own: no visitor needs it. -->
    @if (scene.benching()) {
      @defer (on immediate) {
        <app-bench />
      }
    }
  `,
  styles: `
    :host {
      --edge: clamp(1.5rem, 7vw, 7rem);

      display: grid;
      grid-template-rows: auto 1fr auto;
      box-sizing: border-box;
      min-height: 100dvh;
      padding: var(--edge);
      overflow-x: clip;
    }

    /* It runs out of the picture on the right, because the hall is long. */
    .light-strip {
      height: 3px;
      margin-right: calc(-1 * var(--edge));
      background: var(--accent);
      box-shadow: 0 0 2rem 0.125rem rgb(from var(--accent) r g b / 45%);
    }

    /* The canvas lies behind the whole page. Everything else stands in front of it. */
    .light-strip,
    main,
    footer {
      position: relative;
    }

    [role='alert'] {
      margin: 2rem 0 0;
    }

    button {
      margin-left: 0.5rem;
    }

    footer {
      margin-top: 5rem;
      color: var(--muted);
      font-size: 0.875rem;
      line-height: 1.6;
    }

    footer p {
      max-width: 70ch;
      margin: 0 0 0.75rem;
    }

    /* Over the hall the picture is the page. So the frame takes less room and lets clicks through to it. */
    :host(.over-hall) {
      --edge: clamp(1rem, 3vw, 2.5rem);
    }

    :host(.over-hall) .light-strip {
      visibility: hidden;
    }

    :host(.over-hall) :is(main, footer) {
      pointer-events: none;
    }

    /* The page over the hall fills the space above the footer: its panels lie at the edges of the picture. */
    :host(.over-hall) main {
      display: flex;
      flex-direction: column;
    }

    /* Only its links, so that a visitor can still open the source of a model and its licence. */
    :host(.over-hall) footer a {
      pointer-events: auto;
    }

    /* The lower it is, the more room the picture has. The ground is dark behind all of the text, and fades out
       above it. */
    :host(.over-hall) footer {
      margin: 0 calc(-1 * var(--edge)) calc(-1 * var(--edge));
      padding: 1.5rem var(--edge) 0.75rem;
      background: linear-gradient(
        to top,
        rgb(from var(--night) r g b / 85%),
        rgb(from var(--night) r g b / 68%) calc(100% - 1.5rem),
        transparent
      );
      font-size: 0.75rem;
      line-height: 1.5;
    }

    :host(.over-hall) footer p {
      max-width: 110ch;
      margin: 0;
    }

    /* On a phone the text would need one more line, which pushes the page up. */
    @media (max-width: 47.99rem) {
      :host(.over-hall) footer {
        font-stretch: 95%;
      }
    }

    /* In one row, with the way to Credits at its right end. */
    @media (min-width: 40rem) {
      :host(.over-hall) footer {
        display: flex;
        justify-content: space-between;
        column-gap: 2rem;
      }

      :host(.over-hall) footer p {
        max-width: none;
      }

      :host(.over-hall) footer p:last-child {
        flex: none;
      }
    }
  `,
})
export class App {
  protected readonly catalogue = inject(CatalogueStore);
  protected readonly scene = inject(SceneStore);
  protected readonly commit = inject(PAGE_COMMIT);
  private readonly build = inject(BuildStore);

  /**
   * What a screen reader reads out when the car of a short link has come, maybe after a minute. It reads out what
   * changes in a line, but not the words that a line comes with. So this line belongs to the frame, which is always
   * there, and not to the page of the car.
   */
  protected readonly arrived = computed(() => {
    const saved = this.build.saved();
    const card = saved && this.catalogue.find(saved.carSlug)?.card;
    return card ? `The saved build is open: ${card.make} ${card.model}.` : '';
  });
}
