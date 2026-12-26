import { Location } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Under this name each step of the browser's history keeps the page from which the visitor came to it. */
const CAME_FROM = 'longhallCameFrom';

/** An address without what comes behind "?" and "#". */
const pathOf = (address: string) => address.split(/[?#]/, 1)[0];

/**
 * The way up: from the configurator to the car, from the car to the hall, and from the hall to the street. When that is
 * the page from which the visitor came, it goes back in the history. A new step there would let Back walk to and fro
 * between the two.
 */
@Injectable({ providedIn: 'root' })
export class WayUp {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  /** The page before this one in the history, as far as this site knows it. */
  private cameFrom: string | null = null;
  private here: string | null = null;

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(({ urlAfterRedirects }) => this.arrive(urlAfterRedirects));
  }

  /** @param path Of the page above this one, such as "/hall". */
  go(path: string): void {
    if (this.cameFrom === path) {
      this.location.back();
    } else {
      void this.router.navigateByUrl(path);
    }
  }

  private arrive(address: string): void {
    const { trigger, extras } = this.router.currentNavigation() ?? {};
    const before = this.here;
    this.here = pathOf(address);
    const kept = (this.location.getState() as Record<string, unknown> | null) ?? {};
    if (trigger !== 'imperative' || before === null) {
      // Back, Forward and a reload lead to a step that exists already, and it knows where it came from.
      const from = kept[CAME_FROM];
      this.cameFrom = typeof from === 'string' ? from : null;
      return;
    }
    if (!extras?.replaceUrl && !extras?.skipLocationChange) {
      this.cameFrom = before;
    }
    if (this.cameFrom !== null) {
      // Another view or option takes the place of the step before it, and the router keeps nothing of that.
      this.location.replaceState(this.location.path(true), '', {
        ...kept,
        [CAME_FROM]: this.cameFrom,
      });
    }
  }
}
