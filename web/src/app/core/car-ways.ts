import { computed, inject, Injectable } from '@angular/core';
import { Params } from '@angular/router';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { SceneStore } from '../data/scene-store';
import { CurrentPage } from './current-page';

/** A car, and the way to it. */
export interface CarWay {
  slug: string;
  make: string;
  model: string;
  /** Both, such as "BMW M3". */
  name: string;
  link: readonly string[];
  /** The view, the choices and the open part, for the page with all options. */
  address?: Params;
}

/**
 * The ways from this page to the cars, for the bar, its menu and the arrow keys. They keep to the kind of page: from the
 * options of a car they lead to those of the others, in the same view, with the choices of this visit and at the same
 * part, and from every other page to the page about a car.
 */
@Injectable({ providedIn: 'root' })
export class CarWays {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly scene = inject(SceneStore);
  private readonly page = inject(CurrentPage).now;

  /** In the order of the hall. */
  readonly cars = computed<readonly CarWay[]>(() => {
    const configures = this.scene.destination()?.at === 'configure';
    const query = this.page()?.query;
    return this.catalogue.cars().map(({ card: { slug, make, model } }) => {
      const car = { slug, make, model, name: `${make} ${model}` };
      if (!configures) {
        return { ...car, link: ['/cars', slug] };
      }
      // The view that the visitor wants stands in the address. The camera can show another one, for the open part.
      const [v, part] = ['v', 'part'].map((name) => query?.get(name) ?? undefined);
      const address = { v, o: this.build.linkFor(slug), part };
      return { ...car, link: ['/cars', slug, 'configure'], address };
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
