import { computed, inject, Injectable } from '@angular/core';
import { Destination, Turned } from '../../showroom/contract';
import { hallPositionOf } from '../data/bays';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { Choice, choicesOf } from '../data/choices';
import { PAINT } from '../data/paints';
import { Place } from '../data/place';
import { SceneStore } from '../data/scene-store';
import { seenFrom } from './seen-from';
import type { StillPicture } from './still-pictures';

const STREET =
  'The street before the hall at night: a brick front with the sign LONGHALL, and the cars in their light behind its ' +
  'glass gate.';

/** "a", "a and b", "a, b and c". */
const list = new Intl.ListFormat('en-GB');

/**
 * What the picture shows, in words, for whoever does not see it: a screen reader reads them out. They follow the
 * visitor from place to place, and on a car they name every option that it shows.
 */
@Injectable({ providedIn: 'root' })
export class PictureWords {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly destination = inject(Place).now;

  /** Empty on a page without the picture. */
  readonly now = computed(() => {
    const place = this.destination();
    switch (place?.at) {
      case 'entrance':
        return STREET;
      case 'hall':
        return this.hall(Math.round(this.scene.hallPosition()));
      case 'car':
      case 'configure':
        return this.car(place.slug, place.view.code, this.shownOn(place.slug), this.turned(place));
      default:
        return '';
    }
  });

  /**
   * What did not load, for everybody to read. It says the same of every car that lacks a file, because it has to stay
   * true wherever the visitor goes: without its light model a bay is empty, until they come near and the detailed one
   * stands there. Empty when everything has come.
   */
  readonly missing = computed(() => {
    // Each begins with the name of its file.
    const lost = this.scene.notLoaded().map(({ detail }) => detail);
    if (lost.length === 0) {
      return '';
    }
    const cars = this.catalogue
      .bays()
      .filter(({ car }) => lost.some((detail) => detail.startsWith(`${car.assetFolder}/`)))
      .map(({ car }) => `${car.make} ${car.model}`);
    return cars.length > 0
      ? `The ${list.format(cars)} did not load completely.`
      : 'Part of the showroom did not load.';
  });

  /** Those of a still picture. It shows the hall from its doorway, or a car in its first view and in one of its paints. */
  ofStill(picture: StillPicture): string {
    if (picture.kind !== 'car') {
      return picture.kind === 'street' ? STREET : this.hall(0);
    }
    const car = this.catalogue.find(picture.slug);
    return car
      ? this.car(picture.slug, car.views[0]?.code, choicesOf(car, { [PAINT]: picture.paint }))
      : '';
  }

  private hall(stop: number): string {
    const bays = this.catalogue.bays();
    if (stop === 0) {
      return (
        `The hall from its doorway: an old brick workshop with steel frames under its roof, where ${bays.length} ` +
        'cars stand on both sides, each before a wall of light with its name.'
      );
    }
    const index = bays.findIndex((bay) => hallPositionOf(bay) === stop);
    if (index < 0) {
      // Its car has left the showroom.
      return 'The hall, before an empty bay.';
    }
    const { make, model } = bays[index].car;
    return `The hall, before the ${make} ${model}, car ${index + 1} of ${bays.length}.`;
  }

  /** How somebody has turned the car there. On the way to it, it is as the page asks for it. */
  private turned(place: Extract<Destination, { slug: string }>): Turned | undefined {
    const now = this.scene.turned();
    return !now ? place.turned : now.byHand ? now : undefined;
  }

  /** What the visitor has made of a car, or what somebody tries on it. */
  private shownOn(slug: string): readonly Choice[] {
    const tried = this.scene.tried();
    return tried?.slug === slug ? tried.choices : this.build.choicesFor(slug);
  }

  private car(slug: string, view: string, choices: readonly Choice[], turned?: Turned): string {
    const car = this.catalogue.find(slug);
    if (!car) {
      return '';
    }
    const { make, model } = car.card;
    const seen = car.views.find(({ code }) => code === view);
    const isAtTheWheels = !!seen?.alongM;
    const stored = isAtTheWheels ? 'close view of its wheels' : `${seen?.label.toLowerCase()} view`;
    const from = turned ? seenFrom(turned, isAtTheWheels) : stored;
    const shows = choices.map(({ group, option }) => ` ${group.label}: ${option.label}.`);
    return `${make} ${model}, ${from}, before its light wall.${shows.join('')}`;
  }
}
