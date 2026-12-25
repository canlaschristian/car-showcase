import { Injectable } from '@angular/core';

/** Beside the settings, the only thing that the browser keeps for the next visit: that somebody has been in the hall. */
const KEY = 'longhall.been-in-the-hall';

/** Remembers, in this browser, whether the visitor has been in the hall before. */
@Injectable({ providedIn: 'root' })
export class Visits {
  /** A browser that keeps nothing for a page, as some do in a private window, shows every visitor the street first. */
  beenInTheHall(): boolean {
    try {
      return localStorage.getItem(KEY) !== null;
    } catch {
      return false;
    }
  }

  inTheHall(): void {
    try {
      localStorage.setItem(KEY, 'yes');
    } catch {
      // Then the next visit begins on the street again.
    }
  }
}
