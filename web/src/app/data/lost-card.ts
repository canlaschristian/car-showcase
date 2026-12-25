import { Injectable } from '@angular/core';

const KEY = 'longhall.lost-card';

/**
 * Remembers how often the graphics card has given up for good, so that a page that is loaded again does not end the same
 * way: after the first time the engine starts on Low, and after the second the still pictures come at once
 * (core/showroom-canvas.ts). Only this tab knows it, until it closes, because the next visit may find the card well again.
 */
@Injectable({ providedIn: 'root' })
export class LostCard {
  /** In a browser that keeps nothing for a page, every load is the first one. */
  times(): number {
    try {
      return Number(sessionStorage.getItem(KEY)) || 0;
    } catch {
      return 0;
    }
  }

  gaveUp(): void {
    const times = this.times() + 1;
    try {
      sessionStorage.setItem(KEY, `${times}`);
    } catch {
      // Then the next load starts as this one did.
    }
  }

  /** The visitor wants to begin anew. */
  forget(): void {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing was kept.
    }
  }
}
