import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { BuildStore } from '../data/build-store';
import { CatalogueStore } from '../data/catalogue-store';
import { Choice } from '../data/choices';
import { OwnCars } from '../data/own-cars';
import { PAINT } from '../data/paints';
import { Place } from '../data/place';
import { SceneStore } from '../data/scene-store';
import { CarStill, stillLike, stillOfCar } from '../data/stills';
import { PictureScreen } from './picture-screen';

/** The street, the hall from its doorway, or a car. */
export type StillPicture =
  { kind: 'street' } | { kind: 'hall' } | ({ kind: 'car'; slug: string; paint: string } & CarStill);

const STREET: StillPicture = { kind: 'street' };
const HALL: StillPicture = { kind: 'hall' };

export interface Shown {
  picture: StillPicture;
  /** Whether the 3D picture will show the same, so that the one can melt into the other. */
  isSame: boolean;
}

const isSame = <T extends StillPicture | Shown>(one: T | null, other: T | null) =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * Which still picture stands before the canvas while the 3D picture loads, so that nobody looks at black, or in its place
 * when there is none.
 *
 * It lies exactly where the engine draws the same, and stays until the 3D picture is complete, or until the visitor does
 * something to that. Where no picture shows what will come, such as a car with other rims, it is the hall.
 */
@Injectable({ providedIn: 'root' })
export class StillPictures {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly own = inject(OwnCars);
  private readonly scene = inject(SceneStore);
  private readonly destination = inject(Place).now;
  private readonly screen = inject(PictureScreen);

  /** Whether still pictures stand in for the 3D picture, because there is none to wait for. */
  readonly standIn = computed(() => ['gone', 'cannot-draw'].includes(this.screen.shows()));

  /** The place for which a visitor waits. The opening begins on the street. */
  private readonly place = computed(() => {
    const place = this.destination();
    return place && this.scene.opening() ? { at: 'entrance' as const } : place;
  });

  /** The one that shows the place as the 3D picture will. */
  private readonly like = computed<StillPicture | null>(
    () => {
      const place = this.place();
      if (!place) {
        return null;
      }
      if (place.at === 'entrance') {
        return STREET;
      }
      if (place.at === 'hall') {
        // It shows the cars as they are by default.
        return place.position === 0 && !this.hasOwnCars() ? HALL : null;
      }
      const car = this.catalogue.find(place.slug);
      const still =
        car && !place.turned ? stillLike(car, this.shownOn(place.slug), place.view.code) : null;
      return still && this.ofCar(place.slug, still);
    },
    { equal: isSame },
  );

  /** What stands in for a place when there is no 3D picture: of a car the paint that the visitor chose, and no more. */
  private readonly photo = computed<StillPicture | null>(
    () => {
      const place = this.destination();
      if (!place || place.at === 'entrance' || place.at === 'hall') {
        return place && (place.at === 'hall' ? HALL : STREET);
      }
      const still = stillOfCar(place.slug, this.paintOf(place.slug));
      return still && this.ofCar(place.slug, still);
    },
    { equal: isSame },
  );

  /** What stands before the canvas while the visitor waits. Once it has given way, the 3D picture is there to stay. */
  private readonly before = linkedSignal<
    {
      like: StillPicture | null;
      slug: string | null;
      waits: boolean;
      isThere: boolean;
      isLeft: boolean;
    },
    Shown | null
  >({
    source: () => {
      const place = this.place();
      return {
        like: this.like(),
        slug: place && 'slug' in place ? place.slug : null,
        waits: place !== null && ['loading', 'nothing'].includes(this.screen.shows()),
        isThere: this.scene.ready(),
        isLeft: this.isLeft(),
      };
    },
    computation: ({ like, slug, waits, isThere, isLeft }, previous) => {
      const shown = previous?.value ?? null;
      if (!waits) {
        return null;
      }
      if (isThere) {
        return shown && !isLeft && isSame(shown.picture, like) ? shown : null;
      }
      if (like) {
        return { picture: like, isSame: true };
      }
      // Whoever changes a car before it has come still sees it, without that change.
      const isTheCar = shown?.picture.kind === 'car' && shown.picture.slug === slug;
      const other = isTheCar ? shown.picture : this.hasOwnCars() ? null : HALL;
      return other && { picture: other, isSame: false };
    },
  });

  /** Empty when the 3D picture shows, or when nobody waits for one. Once it has given way, it does not come back. */
  readonly shown = computed<Shown | null>(
    () => {
      const photo = this.standIn() ? this.photo() : null;
      return photo ? { picture: photo, isSame: true } : this.before();
    },
    { equal: isSame },
  );

  /** Whether the 3D picture is as the still one, or not any more: the visitor walks, or turns the car. */
  private isLeft(): boolean {
    const { complete, arrived, turned, hallPosition } = this.scene;
    return (
      complete() ||
      !arrived() ||
      Boolean(turned()?.byHand) ||
      (this.destination()?.at === 'hall' && hallPosition() !== 0)
    );
  }

  /** Nobody's own car is in a still picture. */
  private hasOwnCars(): boolean {
    return this.own.choices().size > 0;
  }

  private ofCar(slug: string, still: CarStill): StillPicture {
    return { kind: 'car', slug, paint: this.paintOf(slug), ...still };
  }

  private paintOf(slug: string): string {
    return this.shownOn(slug).find(({ group }) => group.code === PAINT)?.option.code ?? '';
  }

  /** What the visitor has made of a car, or what somebody tries on it. */
  private shownOn(slug: string): readonly Choice[] {
    const tried = this.scene.tried();
    return tried?.slug === slug ? tried.choices : this.build.choicesFor(slug);
  }
}
