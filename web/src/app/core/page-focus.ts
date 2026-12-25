import { afterNextRender, computed, inject, Injectable, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Route, Router } from '@angular/router';
import { filter, fromEvent, merge } from 'rxjs';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';

/** A page of the site: its kind, which is an entry of app.routes.ts, and the car in its address. */
interface Page {
  kind: Route | null;
  slug: string | null;
}

/**
 * Keeps the place of the keyboard when the page changes, and says what a screen reader would not say by itself. When a
 * browser loads a page it does both, but here only a part of the page changes.
 *
 * Another kind of page gets the focus on its heading, which a screen reader reads out, and Tab goes on from there. The
 * ring shows only for a visitor who uses the keyboard. Where only the car changes, the focus stays on what led to it,
 * such as "Next car", and the words name the car.
 */
@Injectable({ providedIn: 'root' })
export class PageFocus {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly page = signal<Page | null>(null);
  /** The car that has come last while its kind of page stayed. Empty once a heading has said where the visitor is. */
  private readonly nextCar = signal<string | null>(null);
  /**
   * Whether the visitor has used the keyboard last. Browsers draw the ring by a rule like this one themselves, but Safari
   * gives a link that is clicked no focus, and then takes what a program focuses for a step with the keyboard: on an
   * iPhone the ring would show after every tap.
   */
  private usesKeys = false;

  /**
   * A screen reader reads out what changes in a line, but not the words that a line comes with. So the line with these
   * words belongs to the frame of the page (app.ts), which is always there.
   */
  readonly says = computed(() => {
    // The car of a short link comes maybe after a minute.
    const saved = this.build.saved();
    const opened = saved && this.catalogue.find(saved.carSlug)?.card;
    if (opened) {
      return `The saved build is open: ${opened.make} ${opened.model}.`;
    }
    return this.page()?.kind?.path === 'hall' ? this.wayIn() : this.carThatCame();
  });

  constructor() {
    const router = inject(Router);
    const injector = inject(Injector);
    merge(
      fromEvent(window, 'keydown', { capture: true }),
      fromEvent(window, 'pointerdown', { capture: true }),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(({ type }) => (this.usesKeys = type === 'keydown'));
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const route = router.routerState.snapshot.root.firstChild;
        const before = this.page();
        const now = { kind: route?.routeConfig ?? null, slug: route?.paramMap.get('slug') ?? null };
        this.page.set(now);
        if (now.kind !== before?.kind) {
          this.nextCar.set(null);
          // The first page is one that the browser has loaded.
          if (before) {
            afterNextRender(() => this.toHeading(), { injector });
          }
        } else if (now.slug !== before?.slug) {
          this.nextCar.set(now.slug);
        }
      });
  }

  /** Puts the focus on the heading of the page. Tab itself passes by a heading. */
  toHeading(): void {
    const heading = document.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.style.outlineStyle = this.usesKeys ? '' : 'none';
      // How far the page is scrolled is the router's to say.
      heading.focus({ preventScroll: true });
    }
  }

  /** What happens on the way in from the street, and where it ends. */
  private wayIn(): string {
    if (this.scene.opening()) {
      // While the hall still loads, the loading screen says so.
      return this.scene.ready() ? 'The gate opens. Escape or Skip goes straight in.' : '';
    }
    const cars = this.catalogue.bays();
    const inTheDoorway =
      this.scene.arrived()?.at === 'hall' && Math.round(this.scene.hallPosition()) === 0;
    return inTheDoorway && cars.length > 0
      ? `You stand in the doorway. ${cars.length} cars, the first is the ${cars[0].car.make} ${cars[0].car.model}.`
      : '';
  }

  private carThatCame(): string {
    const cars = this.catalogue.bays().map(({ car }) => car);
    const index = cars.findIndex(({ slug }) => slug === this.nextCar());
    return index < 0
      ? ''
      : `${cars[index].make} ${cars[index].model}, car ${index + 1} of ${cars.length}.`;
  }
}
