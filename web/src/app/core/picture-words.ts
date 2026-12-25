import { computed, inject, Injectable } from '@angular/core';
import { hallPositionOf } from '../data/bays';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { Choice, choicesOf } from '../data/choices';
import { SceneStore } from '../data/scene-store';

/**
 * What the picture shows, in words, for whoever does not see it: a screen reader reads them out. They follow the
 * visitor from place to place, and on a car they name every option that it shows.
 */
@Injectable({ providedIn: 'root' })
export class PictureWords {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);

  /** Empty on a page without the picture. */
  readonly now = computed(() => {
    const place = this.scene.destination();
    switch (place?.at) {
      case 'entrance':
        return (
          'The street before the hall at night: a brick front with the sign LONGHALL, and the cars in their light ' +
          'behind its glass gate.'
        );
      case 'hall':
        return this.hall(Math.round(this.scene.hallPosition()));
      case 'car':
      case 'configure':
        return this.car(place.slug, place.view.code, this.build.choicesFor(place.slug));
      default:
        return '';
    }
  });

  /** Those of a car's still picture, which was taken in its first view and with its standard options. */
  ofStill(slug: string): string {
    const car = this.catalogue.find(slug);
    return car ? this.car(slug, car.views[0]?.code, choicesOf(car)) : '';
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

  private car(slug: string, view: string, choices: readonly Choice[]): string {
    const car = this.catalogue.find(slug);
    if (!car) {
      return '';
    }
    const { make, model } = car.card;
    const seen = car.views.find(({ code }) => code === view);
    const from = seen?.alongM ? 'close view of its wheels' : `${seen?.label.toLowerCase()} view`;
    const shows = choices.map(({ group, option }) => ` ${group.label}: ${option.label}.`);
    return `${make} ${model}, ${from}, before its light wall.${shows.join('')}`;
  }
}
