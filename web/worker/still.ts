import type { CarDto } from '../src/app/data/api/models';
import { readLink } from '../src/app/data/build-link';
import { choicesOf } from '../src/app/data/choices';
import { CarStill, stillLike } from '../src/app/data/stills';
import { firstViewOf, viewOf } from '../src/app/data/views';
import { escaped } from './escaped';

/**
 * The still picture that a visitor sees before any program runs. The page itself has the street and the hall, and a
 * script that chooses between them (src/index.html). It does not know the cars, so this Worker tells it.
 *
 * It is the car of the address where a picture shows it as it will be, else the hall. Null leaves the page as it is, with
 * nothing to see yet: without a car the page is one to read.
 *
 * @param cars Those of the catalogue file, for the page of a car.
 */
export function stillOf(url: URL, cars: readonly CarDto[] | null): CarStill | 'hall' | null {
  const [, , slug] = url.pathname.split('/');
  const car = cars?.find(({ card }) => card.slug === slug);
  if (!car) {
    return null;
  }
  const { chosen } = readLink(car, url.searchParams.get('o') ?? undefined);
  const view = viewOf(car, url.searchParams.get('v') ?? '') ?? firstViewOf(car);
  return stillLike(car, choicesOf(car, chosen), view?.code ?? '') ?? 'hall';
}

/** Writes the car into the place that the page has for it, or takes that place away. */
export function withStill(page: string, still: CarStill | 'hall' | null): string {
  if (!still) {
    return page;
  }
  const car =
    still === 'hall'
      ? ''
      : `<template id="car"><div class="still car" style="--reaches: ${still.reaches}">` +
        `<img src="${escaped(still.address)}" alt="" decoding="sync" fetchpriority="high" />` +
        '</div></template>';
  return page.replace('<template id="car"></template>', () => car);
}
