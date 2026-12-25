import { Injectable, signal } from '@angular/core';
import { BuildDto, BuildLineDto } from './api/models';
import { keep, readKept } from './kept';

const CHOICES = 'longhall.cars';
const LINKS = 'longhall.links';
/** So many short links it keeps, the last ones. Each takes about 1 KB. */
const MOST_LINKS = 10;

/**
 * What this browser keeps of the cars that the visitor has made: the choices for each car that is not standard, and the
 * last short links with the builds behind them, which open without the database. It needs no account, and nothing of it
 * leaves the browser.
 */
@Injectable({ providedIn: 'root' })
export class OwnCars {
  private readonly kept = signal(readLinks());

  /** The builds behind the short links, the newest first. */
  readonly links = this.kept.asReadonly();

  /** The choices as codes of an address, by the slug of the car. */
  choices(): ReadonlyMap<string, string> {
    return new Map(
      Object.entries(objectOf(parse(CHOICES))).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  }

  /**
   * Keeps the choices of a car, or forgets a car that is standard again. It reads what is kept first, because another tab
   * may have kept something meanwhile.
   */
  keepChoices(slug: string, codes: string | null): void {
    const cars = new Map(this.choices());
    if (codes === null) {
      cars.delete(slug);
    } else {
      cars.set(slug, codes);
    }
    keep(CHOICES, cars.size > 0 ? JSON.stringify(Object.fromEntries(cars)) : null);
  }

  keepLink(build: BuildDto): void {
    const byCode = new Map<string, BuildDto>();
    for (const each of [build, ...readLinks(), ...this.kept()]) {
      if (!byCode.has(each.shareCode)) {
        byCode.set(each.shareCode, each);
      }
    }
    const links = [...byCode.values()].slice(0, MOST_LINKS);
    this.kept.set(links);
    keep(LINKS, JSON.stringify(links));
  }
}

/** An earlier version of this page, or the visitor themselves, may have left something else there. */
function readLinks(): readonly BuildDto[] {
  const links = parse(LINKS);
  return Array.isArray(links) ? links.filter(isBuild) : [];
}

function parse(name: string): unknown {
  try {
    return JSON.parse(readKept(name) ?? 'null');
  } catch {
    return null;
  }
}

const objectOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const isBuild = (value: unknown): value is BuildDto => {
  const { shareCode, carSlug, viewCode, savedAtUtc, basePrice, totalPrice, lines } =
    objectOf(value);
  return (
    [shareCode, carSlug, viewCode, savedAtUtc].every((text) => typeof text === 'string') &&
    [basePrice, totalPrice].every((price) => typeof price === 'number') &&
    Array.isArray(lines) &&
    lines.every(isLine)
  );
};

const isLine = (value: unknown): value is BuildLineDto => {
  const { groupCode, optionCode, label, price } = objectOf(value);
  return (
    [groupCode, optionCode, label].every((text) => typeof text === 'string') &&
    typeof price === 'number'
  );
};
