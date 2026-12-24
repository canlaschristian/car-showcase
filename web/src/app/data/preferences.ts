import { Injectable, signal } from '@angular/core';
import { Quality } from '../../showroom/contract';

const QUALITY = 'longhall.quality';
const NUMBER_KEYS = 'longhall.number-keys';

const levels: readonly string[] = ['high', 'medium', 'low'] satisfies Quality[];

/**
 * What the visitor has chosen in the menu "Settings". This browser keeps it for the next visit, and it says nothing
 * about them. What is as it was at first is not kept.
 */
@Injectable({ providedIn: 'root' })
export class Preferences {
  private readonly chosenQuality = signal(qualityOf(read(QUALITY)));
  private readonly switchedOn = signal(read(NUMBER_KEYS) !== 'off');

  /** The level of the picture, or "auto": then the engine chooses it. */
  readonly quality = this.chosenQuality.asReadonly();

  /**
   * Whether the keys 1 to 5 choose the view of a car. Somebody who speaks to their computer may press them without
   * meaning to, so they can be switched off (WCAG 2.1.4).
   */
  readonly numberKeys = this.switchedOn.asReadonly();

  chooseQuality(level: Quality | 'auto'): void {
    this.chosenQuality.set(level);
    write(QUALITY, level === 'auto' ? null : level);
  }

  switchNumberKeys(on: boolean): void {
    this.switchedOn.set(on);
    write(NUMBER_KEYS, on ? null : 'off');
  }
}

function qualityOf(kept: string | null): Quality | 'auto' {
  return kept !== null && levels.includes(kept) ? (kept as Quality) : 'auto';
}

/** A browser that keeps nothing for a page, as some do in a private window, refuses both. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // Then the choice holds for this visit.
  }
}
