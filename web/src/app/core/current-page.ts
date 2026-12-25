import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, Subject } from 'rxjs';

/** A page of the site, by its address. */
export interface Page {
  /** The path of its entry in app.routes.ts, such as "cars/:slug". */
  kind: string;
  /** The car in its address. */
  slug: string | null;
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
        const route = router.routerState.snapshot.root.firstChild;
        const before = this.open();
        const now = {
          kind: route?.routeConfig?.path ?? '**',
          slug: route?.paramMap.get('slug') ?? null,
        };
        this.open.set(now);
        this.changed.next({ before, now });
      });
  }
}
