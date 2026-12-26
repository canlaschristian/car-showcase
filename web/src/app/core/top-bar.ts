import { Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { SceneStore } from '../data/scene-store';
import { Icon } from '../ui/icon';
import { CarList } from './car-list';
import { CarWays } from './car-ways';
import { Covers } from './covers';
import { CurrentPage } from './current-page';
import { CAR_STEPS, keyForThePage } from './keys';
import { GivesWay } from './side-panel';
import { WayUp } from './way-up';

/**
 * The bar on top of every page: the name of the showroom, which leads up, the car with the ways to the others, how it
 * all works, and the settings. The street has none, because the name stands on its building.
 */
@Component({
  selector: 'app-top-bar',
  imports: [RouterLink, Icon, CarList, GivesWay, Covers],
  host: {
    '[class.waits]': 'scene.opens()',
    '[class.at-a-car]': '!!ways.here()',
    '(window:keydown)': 'key($event)',
  },
  template: `
    @if (shows()) {
      <header [appCovers]="!!ways.here()">
        <a class="wordmark" [href]="up().path" [attr.aria-label]="up().words" (click)="goUp($event)"
          >Longhall</a
        >
        @if (ways.cars().length > 0) {
          <nav aria-label="Cars" appGivesWay>
            @let here = ways.here();
            <!-- At the ends of the hall a way keeps its place without an address, so that it keeps the focus. -->
            @if (here) {
              @let previous = ways.previous();
              <a
                rel="prev"
                role="link"
                class="button quiet icon"
                [routerLink]="previous?.link"
                [queryParams]="previous?.address"
                [attr.aria-disabled]="previous ? null : true"
                [attr.tabindex]="previous ? null : 0"
                [attr.aria-label]="previous ? 'Previous car: ' + previous.name : 'Previous car'"
                [title]="previous ? 'Previous car: ' + previous.name : 'Previous car'"
              >
                <app-icon name="left" />
              </a>
            }
            <button
              type="button"
              class="button quiet which"
              popovertarget="cars"
              [attr.aria-label]="
                here && here.name + ', ' + ways.place() + ' of ' + ways.cars().length + '. All cars'
              "
            >
              @if (here) {
                <span class="names">
                  <span
                    ><span class="make">{{ here.make }}</span
                    >&ngsp;<span class="model">{{ here.model }}</span></span
                  >
                  <!-- They keep the room for the longest name, so that the arrow beside it never moves. -->
                  @for (car of ways.cars(); track car.slug) {
                    <span class="room" [attr.data-name]="car.name"></span>
                  }</span
                >&ngsp; <small>{{ ways.place() }} of {{ ways.cars().length }}</small>
              } @else {
                All cars
              }
              <app-icon name="down" />
            </button>
            @if (here) {
              @let next = ways.next();
              <a
                rel="next"
                role="link"
                class="button quiet icon"
                [routerLink]="next?.link"
                [queryParams]="next?.address"
                [attr.aria-disabled]="next ? null : true"
                [attr.tabindex]="next ? null : 0"
                [attr.aria-label]="next ? 'Next car: ' + next.name : 'Next car'"
                [title]="next ? 'Next car: ' + next.name : 'Next car'"
              >
                <app-icon name="right" />
              </a>
            }
            <div #menu id="cars" popover="auto"><app-car-list (chosen)="closeMenu()" /></div>
          </nav>
        }
        <div class="tools" appGivesWay>
          <a
            class="button quiet about"
            routerLink="/about"
            [attr.aria-current]="page.now()?.kind === 'about' ? 'page' : null"
          >
            <app-icon name="about" /><span class="words">How it works</span>
          </a>
          <!-- They are all about the 3D picture. -->
          @if (scene.canDraw()) {
            <button type="button" class="button quiet" popovertarget="settings">
              <app-icon name="settings" /><span class="words">Settings</span>
            </button>
          }
        </div>
      </header>
    }
  `,
  styleUrl: './top-bar.scss',
})
export class TopBar {
  protected readonly page = inject(CurrentPage);
  protected readonly scene = inject(SceneStore);
  protected readonly ways = inject(CarWays);
  private readonly router = inject(Router);
  // Here, because it has to hear of every page from the first one on, and the bar outlives them.
  private readonly wayUp = inject(WayUp);
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');

  protected readonly shows = computed(() => !!this.page.now()?.kind);

  protected readonly up = computed(() =>
    this.page.now()?.kind === 'hall'
      ? { path: '/', words: 'Longhall, back to the street' }
      : { path: '/hall', words: 'Longhall, to the hall' },
  );

  constructor() {
    // Back in the browser leads to another page while the menu is open too.
    this.page.changed.pipe(takeUntilDestroyed()).subscribe(() => this.closeMenu());
  }

  protected goUp(event: MouseEvent): void {
    // With a key or another button the browser opens the link in a tab or a window of its own.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.wayUp.go(this.up().path);
  }

  /** The arrows open the car beside this one. */
  protected key(event: KeyboardEvent): void {
    const step = CAR_STEPS[event.key];
    if (!step || !this.ways.here() || !keyForThePage(event)) {
      return;
    }
    event.preventDefault();
    const way = step === 1 ? this.ways.next() : this.ways.previous();
    if (way) {
      void this.router.navigate([...way.link], { queryParams: way.address });
    }
  }

  protected closeMenu(): void {
    const menu = this.menu()?.nativeElement;
    if (menu?.matches(':popover-open')) {
      menu.hidePopover();
    }
  }
}
