import { InjectionToken } from '@angular/core';

/** The build puts the commit in this place, see "define" in angular.json. */
declare const BUILD_COMMIT: string;

/** The commit that this page was built from, or "dev" on a developer's machine. */
export const PAGE_COMMIT = new InjectionToken<string>('PAGE_COMMIT', {
  providedIn: 'root',
  factory: () => BUILD_COMMIT.slice(0, 7),
});
