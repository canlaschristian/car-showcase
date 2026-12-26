import { computed, DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { Destination } from '../../showroom/contract';
import { hallPositionOf } from './bays';
import { CatalogueStore } from './catalogue-store';

/**
 * What a page over the hall says: a place, "comes" while the catalogue is on its way that has to tell it, or nothing, as
 * for a car that has left the showroom.
 */
export type PlaceOfPage = Destination | 'comes' | null;

const isSame = (one: PlaceOfPage, other: PlaceOfPage) =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * Where the visitor is meant to be. The page that is open says it, for as long as it is open, so no page has to take
 * anything back when it goes. A page to read says nothing. SceneBridge leads the camera to the place, and the frame of
 * the page looks like it (app.ts).
 */
@Injectable({ providedIn: 'root' })
export class Place {
  private readonly catalogue = inject(CatalogueStore);
  private readonly page = signal<(() => PlaceOfPage) | null>(null);
  private readonly said = computed(() => this.page()?.() ?? null, { equal: isSame });
  private readonly stood = signal(0);
  private readonly presses = signal(0);

  /** Empty on a page to read, and while the place comes. It is compared by value, so to repeat it moves nothing. */
  readonly now = computed<Destination | null>(() => {
    const said = this.said();
    return said === 'comes' ? null : said;
  });

  /** Whether the page lies over the hall. The frame around it looks like that from the first moment on. */
  readonly overHall = computed(() => this.said() !== null);

  /** How often the camera was sent back to the place that it has already. */
  readonly repeats = this.presses.asReadonly();

  /**
   * Where the page of the hall opens, as a hall position: where the visitor last stood there, before the car that they
   * come from, or in the doorway.
   */
  readonly standingInHall = this.stood.asReadonly();

  /** For the constructor of a page: it leads the visitor there until it closes. */
  leadTo(place: () => PlaceOfPage): void {
    this.page.set(place);
    inject(DestroyRef).onDestroy(() => {
      this.comeFrom(untracked(place));
      this.page.update((page) => (page === place ? null : page));
    });
  }

  /**
   * Sends the camera back to the place as the page says it, after the visitor has turned the car there. Nothing in the
   * address tells that, so the presses are counted.
   */
  repeat(): void {
    this.presses.update((presses) => presses + 1);
  }

  /** The visitor stands there in the hall. */
  standAt(position: number): void {
    this.stood.set(position);
  }

  private comeFrom(place: PlaceOfPage): void {
    if (!place || place === 'comes') {
      return;
    }
    if (place.at === 'entrance') {
      this.stood.set(0);
    } else if ('slug' in place) {
      const bay = this.catalogue.bays().find(({ car }) => car.slug === place.slug);
      if (bay) {
        this.stood.set(hallPositionOf(bay));
      }
    }
  }
}
