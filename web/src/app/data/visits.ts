import { Injectable } from '@angular/core';
import { keep, readKept } from './kept';

const KEY = 'longhall.been-in-the-hall';

/** Remembers, in this browser, whether the visitor has been in the hall before. */
@Injectable({ providedIn: 'root' })
export class Visits {
  /** A browser that keeps nothing for a page shows every visitor the street first. */
  beenInTheHall(): boolean {
    return readKept(KEY) !== null;
  }

  inTheHall(): void {
    keep(KEY, 'yes');
  }
}
