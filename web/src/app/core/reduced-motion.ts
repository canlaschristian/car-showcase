import { DestroyRef, inject, InjectionToken, Signal, signal } from '@angular/core';

/**
 * Whether the visitor asked their system for less motion. Then the camera cuts with a short fade instead of
 * flying (section 2.3 of PLAN.md). It follows the setting while the page is open.
 */
export const PREFERS_REDUCED_MOTION = new InjectionToken<Signal<boolean>>(
  'PREFERS_REDUCED_MOTION',
  {
    providedIn: 'root',
    factory: () => {
      const reduced = signal(false);
      // A test browser may not know the question at all.
      const query =
        typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (query) {
        reduced.set(query.matches);
        const follow = (change: MediaQueryListEvent) => reduced.set(change.matches);
        query.addEventListener('change', follow);
        inject(DestroyRef).onDestroy(() => query.removeEventListener('change', follow));
      }
      return reduced.asReadonly();
    },
  },
);
