import { DOCUMENT, inject, InjectionToken } from '@angular/core';

/** Loads the page again, at the address where the visitor is. A test counts it instead. */
export const RELOAD = new InjectionToken<() => void>('RELOAD', {
  providedIn: 'root',
  factory: () => {
    const { location } = inject(DOCUMENT);
    return () => location.reload();
  },
});
