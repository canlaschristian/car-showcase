import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, ParamMap, Router } from '@angular/router';
import { filter, Subject } from 'rxjs';

/** The page with all options of a car. The page "cars/:slug", which tells about it, has the same frame. */
export const CAR_OPTIONS = 'cars/:slug/configure';
/** The page of a short link, until the car behind it is here. */
export const SHORT_LINK = 'b/:code';

/** A page of the site, by its address. */
export interface Page {
  /** The path of its entry in app.routes.ts, such as "cars/:slug". */
  kind: string;
  /** The car in its address. */
  slug: string | null;
  /** What stands behind "?" in its address. */
  query: ParamMap;
  /** Whether Back or Forward has led there: to an address that the browser has kept from before. */
  again: boolean;
}

/** Which page is open: for the parts of the frame, which stay while one page follows another. */
@Injectable({ providedIn: 'root' })
export class CurrentPage {
  private readonly open = signal<Page | null>(null);

  /** Empty until the first page is there. */
  readonly now = this.open.asReadonly();

  /** Another address is open now. The page before it is empty for the first one, which the browser itself has loaded. */
  readonly changed = new Subject<{ before: Page | null; now: Page }>();

  constructor() {
    const router = inject(Router);
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const { root } = router.routerState.snapshot;
        const before = this.open();
        const now = {
          kind: root.firstChild?.routeConfig?.path ?? '**',
          slug: root.firstChild?.paramMap.get('slug') ?? null,
          query: root.queryParamMap,
          again: (router.currentNavigation()?.trigger ?? 'imperative') !== 'imperative',
        };
        this.open.set(now);
        this.changed.next({ before, now });
      });
  }
}
