import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Bench } from './core/bench';
import { PageFocus } from './core/page-focus';
import { PerfPanel } from './core/perf-panel';
import { Reload } from './core/reload';
import { Settings } from './core/settings';
import { ShowroomCanvas } from './core/showroom-canvas';
import { UnexpectedErrors } from './core/unexpected-errors';
import { CatalogueStore } from './data/catalogue-store';
import { PAGE_COMMIT } from './data/page-commit';
import { SceneStore } from './data/scene-store';

/** The frame around every page. */
@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet, ShowroomCanvas, Settings, PerfPanel, Bench],
  host: { '[class.over-hall]': 'scene.overHall()' },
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
      @if (errors.stuck()) {
        <!-- Above the outlet, or a page with a mistake would keep it from being drawn. The link loads everything anew. -->
        <p role="alert" class="stuck">
          Something went wrong.
          <button type="button" class="button" (click)="reload.now()">Reload the page</button>
          <a class="button" href="/hall">Go to the hall</a>
        </p>
      }
      <p class="for-screen-readers" aria-live="polite">{{ focus.says() }}</p>
      <router-outlet />
    </main>
    <footer>
      <p class="long">
        @if (!onTheStreet()) {
          By Christian Canlas.
        }
        A non-commercial portfolio project, not affiliated with or endorsed by any car maker. Names
        only identify the cars. Prices are invented. Complaints: the
        <a href="https://github.com/canlaschristian/car-showcase/issues">Issues page</a> on GitHub.
      </p>
      <!-- In its place where a small screen shows the hall. The whole text stands on the pages About and Credits. -->
      <p class="short">
        @if (!onTheStreet()) {
          <span class="maker">By Christian Canlas.</span>&ngsp;
        }
        <span>Not affiliated with any car maker.</span>
      </p>
      @for (credit of catalogue.sharedCredits(); track credit.sourceUrl) {
        <p class="credit">
          3D model: <a [href]="credit.sourceUrl">{{ credit.title }}</a> by {{ credit.author }},
          <a [href]="credit.licenceUrl">{{ credit.licence.replaceAll('-', ' ') }}</a>.
          {{ credit.changesMade }}
        </p>
      }
      <div class="ways">
        <span class="commit">Commit {{ commit }}</span>
        <a routerLink="/about">About</a>
        <a routerLink="/credits">Credits</a>
        <!-- They are all about the 3D picture. -->
        @if (scene.canDraw()) {
          <app-settings />
        }
      </div>
    </footer>
    <!-- This panel and the tour after it are only for measuring. Each is a file of its own, which no visitor loads. -->
    @if (scene.measuring() && scene.destination()) {
      @defer (on immediate) {
        <app-perf-panel />
      }
    }
    <!-- It outlives the pages, because its tour leads from one to the next. -->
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
      /* Never wider than the window: what does not fit wraps, because the page does not scroll sideways. */
      grid-template-columns: minmax(0, 1fr);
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

    /* It covers what is left of the page, such as a loading screen that would stay for ever, but not the footer. */
    .stuck,
    main:has(.stuck) + footer {
      z-index: 1;
    }

    .stuck {
      position: fixed;
      inset: 0;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 1rem;
      margin: 0;
      background: var(--night);
    }

    .stuck > button {
      margin: 0;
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

    .ways {
      display: flex;
      gap: 0.875rem;
      white-space: nowrap;
    }

    /* In two rows where one is too narrow. Over the hall it stays in one, because the text beside it gives way. */
    :host(:not(.over-hall)) .ways {
      flex-wrap: wrap;
    }

    /* The first two are for the picture: its short text has little room, and its settings change nothing elsewhere.
       The commit is for a page to read, because over the picture the legal text needs the room. */
    .short,
    :host(:not(.over-hall)) app-settings,
    :host(.over-hall) .commit {
      display: none;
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
      --fade: 1.5rem;

      margin: 0 calc(-1 * var(--edge)) calc(-1 * var(--edge));
      padding: 1.5rem var(--edge) 0.75rem;
      background: linear-gradient(
        to top,
        rgb(from var(--night) r g b / 85%),
        rgb(from var(--night) r g b / 68%) calc(100% - var(--fade)),
        transparent
      );
      font-size: 0.75rem;
      line-height: 1.5;
    }

    :host(.over-hall) footer p {
      max-width: 110ch;
      margin: 0;
    }

    /* In one row, with the ways to Credits and to the settings at its right end. */
    @media (min-width: 40rem) {
      :host(.over-hall) footer {
        display: flex;
        justify-content: space-between;
        column-gap: 1.5rem;
      }

      :host(.over-hall) footer p {
        max-width: none;
      }
    }

    /* The high contrast mode of Windows may have black letters. */
    @media (forced-colors: active) {
      :host(.over-hall) footer {
        background: Canvas;
      }
    }

    /* On a phone, upright or on its side, the picture needs the room: one line, as high as a finger. Where the screen
       is too narrow for its text, that takes two rows of the same height. */
    @media (max-width: 47.99rem), (max-height: 32rem) {
      :host(.over-hall) footer {
        --fade: 0.5rem;

        display: flex;
        align-items: center;
        justify-content: space-between;
        column-gap: 0.75rem;
        min-height: 2.75rem;
        padding-block: 0;
        font-stretch: 87%;
      }

      :host(.over-hall) :is(.long, .credit) {
        display: none;
      }

      :host(.over-hall) .short {
        display: block;
        line-height: 1.25;
      }

      /* An upright phone has one above the other, and never breaks one of them. */
      .short > span {
        display: inline-block;
      }

      :host(.over-hall) .ways {
        gap: 0.25rem;
        margin-right: -0.375rem;
      }

      :host(.over-hall) .ways > a {
        padding: 0.8125rem 0.375rem;
      }
    }

    /* A very narrow phone still has room for the text in two rows when its letters are narrow too. */
    @media (max-width: 21.49rem) {
      :host(.over-hall) footer {
        font-stretch: 75%;
      }
    }

    /* A phone at a zoom of 150% or more. At 200% the text would get less room than its longest words need, so it takes
       a row of its own above the ways. There is one row for it, so the maker stands only on the page About. */
    @media (max-width: 17.99rem) {
      :host(.over-hall) footer {
        flex-wrap: wrap;
      }

      :host(.over-hall) .short {
        flex: 1 1 4.5rem;
      }

      .short > .maker {
        display: none;
      }

      /* The first of them starts below the first letter of the text. */
      :host(.over-hall) .ways {
        margin-left: -0.375rem;
      }
    }
  `,
})
export class App {
  protected readonly catalogue = inject(CatalogueStore);
  protected readonly scene = inject(SceneStore);
  protected readonly focus = inject(PageFocus);
  protected readonly errors = inject(UnexpectedErrors);
  protected readonly reload = inject(Reload);
  protected readonly commit = inject(PAGE_COMMIT);

  /** The page of the street names its maker itself, right above the last line. */
  protected readonly onTheStreet = computed(() => this.scene.destination()?.at === 'entrance');
}
