import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Bench } from './core/bench';
import { PageFocus } from './core/page-focus';
import { PerfPanel } from './core/perf-panel';
import { PointerLabel } from './core/pointer-label';
import { Reload } from './core/reload';
import { SeenFocus } from './core/seen-focus';
import { Settings } from './core/settings';
import { SharedCarLine } from './core/shared-car-line';
import { ShowroomCanvas } from './core/showroom-canvas';
import { GivesWay } from './core/side-panel';
import { TopBar } from './core/top-bar';
import { UnexpectedErrors } from './core/unexpected-errors';
import { CatalogueStore } from './data/catalogue-store';
import { DeveloperTools } from './data/developer-tools';
import { PAGE_COMMIT } from './data/page-commit';
import { Place } from './data/place';
import { SceneStore } from './data/scene-store';

/** The frame around every page: the bar on top, the picture behind it, and the last line. */
@Component({
  selector: 'app-root',
  imports: [
    RouterLink,
    RouterOutlet,
    ShowroomCanvas,
    TopBar,
    SharedCarLine,
    Settings,
    PointerLabel,
    GivesWay,
    PerfPanel,
    Bench,
  ],
  host: {
    '[class.over-hall]': 'place.overHall()',
    '[class.at-street]': "frame() === 'street'",
    '[class.at-hall]': "frame() === 'hall'",
    '[class.at-car]': "frame() === 'car'",
    '[class.reads]': "frame() === 'reads'",
  },
  template: `
    <!-- It shows only while it has the focus, and goes past the bar. -->
    <button type="button" class="button skip" (click)="focus.toHeading()">Skip to the page</button>
    <app-top-bar />
    <app-showroom-canvas />
    <main [appGivesWay]="frame() === 'reads'">
      @if (catalogue.state() === 'failed') {
        <p role="alert" class="no-cars">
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
      <app-shared-car-line />
      <p class="for-screen-readers" aria-live="polite">{{ focus.says() }}</p>
      <router-outlet />
    </main>
    @if (place.overHall()) {
      <!-- One line, because the picture needs the room. The whole text stands on the pages to read. -->
      <footer class="line" appGivesWay>
        <p>
          @if (frame() !== 'street') {
            By <a routerLink="/about">Christian Canlas</a>.
          }
          Not affiliated with any car maker.
          <span class="invented">Prices are invented.</span>
        </p>
        <a class="credits" routerLink="/credits">Credits</a>
        <!-- The street has no bar for it. They are all about the 3D picture. -->
        @if (frame() === 'street' && scene.canDraw()) {
          <button type="button" class="as-link" popovertarget="settings">Settings</button>
        }
      </footer>
    } @else {
      <footer appGivesWay>
        <p>
          Longhall is a non-commercial portfolio project by Christian Canlas. It is not affiliated
          with or endorsed by any car maker. Names only identify the cars. Prices are invented.
          Complaints: the
          <a href="https://github.com/canlaschristian/car-showcase/issues">Issues page</a> on
          GitHub.
        </p>
        @for (credit of catalogue.sharedCredits(); track credit.sourceUrl) {
          <p class="credit">
            3D model: <a [href]="credit.sourceUrl">{{ credit.title }}</a> by {{ credit.author }},
            <a [href]="credit.licenceUrl">{{ credit.licence.replaceAll('-', ' ') }}</a>.
            {{ credit.changesMade }}
          </p>
        }
        <p class="ways">
          <a routerLink="/about">How it works</a>
          <a routerLink="/credits">Credits</a>
          <span>Version {{ commit }}</span>
        </p>
      </footer>
    }
    @if (scene.canDraw()) {
      <app-settings />
      <app-pointer-label />
    }
    <!-- This panel and the tour after it are only for measuring. Each is a file of its own, which no visitor loads. -->
    @if (tools.measuring() && place.now()) {
      @defer (on immediate) {
        <app-perf-panel />
      }
    }
    <!-- It outlives the pages, because its tour leads from one to the next. -->
    @if (tools.benching()) {
      @defer (on immediate) {
        <app-bench />
      }
    }
  `,
  styleUrl: './app.scss',
})
export class App {
  protected readonly catalogue = inject(CatalogueStore);
  protected readonly scene = inject(SceneStore);
  protected readonly place = inject(Place);
  protected readonly tools = inject(DeveloperTools);
  protected readonly focus = inject(PageFocus);
  protected readonly errors = inject(UnexpectedErrors);
  protected readonly reload = inject(Reload);
  protected readonly commit = inject(PAGE_COMMIT);

  /**
   * What the frame leaves room for: the words of the street, the floor of the hall, the panel of a car, or a page to
   * read. A page of a car lies over the hall before the catalogue tells where it stands.
   */
  protected readonly frame = computed(() => {
    if (!this.place.overHall()) {
      return 'reads';
    }
    const at = this.place.now()?.at;
    return at === 'entrance' ? 'street' : at === 'hall' ? 'hall' : 'car';
  });

  constructor() {
    // It works by itself, from the first page on.
    inject(SeenFocus);
  }
}
