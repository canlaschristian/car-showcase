import { computed, inject, Injectable } from '@angular/core';
import { Params } from '@angular/router';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';

/** A car, and the way to it. */
export interface CarWay {
  slug: string;
  make: string;
  model: string;
  /** Both, such as "BMW M3". */
  name: string;
  link: readonly string[];
  /** The view and the choices, for a configurator. */
  address?: Params;
}

/**
 * The ways from this page to the cars, for the bar, its menu and the arrow keys. They keep to the kind of page: from a
 * configurator they lead to the others, in the same view and with the choices of this visit, and from every other page
 * to the page of a car.
 */
@Injectable({ providedIn: 'root' })
export class CarWays {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);

  /** In the order of the hall. */
  readonly cars = computed<readonly CarWay[]>(() => {
    const at = this.scene.destination();
    return this.catalogue.cars().map(({ card: { slug, make, model } }) => {
      const car = { slug, make, model, name: `${make} ${model}` };
      return at?.at === 'configure'
        ? {
            ...car,
            link: ['/cars', slug, 'configure'],
            address: { v: at.view.code, o: this.build.linkFor(slug) },
          }
        : { ...car, link: ['/cars', slug] };
    });
  });

  /** Where the car of this page stands among them: 1 is the first. Empty on a page without a car. */
  readonly place = computed(() => {
    const at = this.scene.destination();
    const index = at && 'slug' in at ? this.cars().findIndex(({ slug }) => slug === at.slug) : -1;
    return index < 0 ? null : index + 1;
  });

  readonly here = computed(() => this.from(0));
  /** The first car has none before it, and the last one none after it. */
  readonly previous = computed(() => this.from(-1));
  readonly next = computed(() => this.from(1));

  private from(steps: number): CarWay | undefined {
    const place = this.place();
    return place === null ? undefined : this.cars()[place - 1 + steps];
  }
}
