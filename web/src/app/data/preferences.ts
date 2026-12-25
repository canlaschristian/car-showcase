import { Injectable, signal } from '@angular/core';
import { Quality } from '../../showroom/contract';

const QUALITY = 'longhall.quality';
const FOUND_LEVEL = 'longhall.found-level';
const NUMBER_KEYS = 'longhall.number-keys';

/** From the highest to the lowest. */
const levels: readonly string[] = ['high', 'medium', 'low'] satisfies Quality[];

const DAY_MS = 86_400_000;
/** Every so many days the engine may try one level more: perhaps the computer was only busy that day. */
const TRIES_HIGHER_AFTER_DAYS = 30;

/**
 * What the visitor has chosen in the menu "Settings", and the level that the engine found for this device. This browser
 * keeps it for the next visit, and it says nothing about them. What is as it was at first is not kept.
 */
@Injectable({ providedIn: 'root' })
export class Preferences {
  private readonly chosenQuality = signal(qualityOf(read(QUALITY)));
  private readonly switchedOn = signal(read(NUMBER_KEYS) !== 'off');

  /** The level of the picture, or "auto": then the engine chooses it. */
  readonly quality = this.chosenQuality.asReadonly();

  /**
   * Whether the number keys choose the view of a car. Somebody who speaks to their computer may press them without
   * meaning to, so they can be switched off (WCAG 2.1.4).
   */
  readonly numberKeys = this.switchedOn.asReadonly();

  /** Whoever lets the engine choose lets it begin anew, also where it had found a level before. */
  chooseQuality(level: Quality | 'auto'): void {
    this.chosenQuality.set(level);
    write(QUALITY, level === 'auto' ? null : level);
    if (level === 'auto') {
      write(FOUND_LEVEL, null);
    }
  }

  /**
   * The level on which the engine may start, because it had found it at an earlier visit: the same one for a month, and
   * then one level more. Empty when it knows nothing, or may start as high as it likes.
   */
  foundLevel(): Quality | null {
    const [level, day] = (read(FOUND_LEVEL) ?? '').split(' ');
    const found = levels.indexOf(level);
    const months = Math.floor((Date.now() - Date.parse(day)) / DAY_MS / TRIES_HIGHER_AFTER_DAYS);
    const start = found - Math.max(0, months);
    return found > 0 && start > 0 ? (levels[start] as Quality) : null;
  }

  /** The engine has found the level that this device can draw in time. On High there is nothing to remember. */
  keepFoundLevel(level: Quality): void {
    const today = new Date().toISOString().slice(0, 10);
    write(FOUND_LEVEL, level === 'high' ? null : `${level} ${today}`);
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
