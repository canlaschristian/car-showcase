import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable, tap } from 'rxjs';
import { BayDto, CarDto, CreditDto } from './api/models';
import { CatalogueRepository, LatestCar } from './catalogue-repository';

/**
 * The close view of the wheels, which the engine cannot show yet: where the picture is too narrow for both wheels, it
 * has to look at the front one. Until it does, no part of the page gets this view, so it has no button and no key.
 */
const NOT_SHOWN_YET = 'detail';

/** The cars of the showroom, with their options, prices, figures and views. */
@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  private readonly repository = inject(CatalogueRepository);

  private readonly file = rxResource({ stream: () => this.repository.load() });

  /** Cars that the API has sent during this visit. They replace those of the file. */
  private readonly latest = signal<ReadonlyMap<string, CarDto>>(new Map());

  readonly state = computed(() =>
    this.file.hasValue() ? 'ready' : this.file.isLoading() ? 'loading' : 'failed',
  );

  /**
   * In the order of the bays. A car keeps the model of the file, which came online together with this page: during a
   * deploy the API already names the next one before its files are there.
   */
  readonly cars = computed<readonly CarDto[]>(() => {
    const cars = this.file.hasValue() ? this.file.value().cars : [];
    return cars.map((car) => {
      const { slug, assetFolder } = car.card;
      const latest = this.latest().get(slug);
      const now = latest ? { ...latest, card: { ...latest.card, assetFolder } } : car;
      return { ...now, views: now.views.filter(({ code }) => code !== NOT_SHOWN_YET) };
    });
  });

  /** Which car stands where in the hall. The anchor is the name of a place in the file of the hall. */
  readonly bays = computed<readonly BayDto[]>(() => {
    const bays = this.file.hasValue() ? this.file.value().showroom.bays : [];
    return bays.map((bay) => ({ ...bay, car: this.find(bay.car.slug)?.card ?? bay.car }));
  });

  /** Every model of the showroom: who made it, where it comes from, its licence and what was changed. */
  readonly credits = computed<readonly CreditDto[]>(() =>
    this.file.hasValue() ? this.file.value().credits : [],
  );

  /**
   * Credits of models that stand for no car of their own, such as the car that stands in for one. Every page
   * shows them. The model of a car is credited with the car.
   */
  readonly sharedCredits = computed<readonly CreditDto[]>(() =>
    this.file.hasValue()
      ? this.file.value().credits.filter((credit) => credit.carSlug === null)
      : [],
  );

  find(slug: string): CarDto | undefined {
    return this.cars().find(({ card }) => card.slug === slug);
  }

  /** The first car has no previous one, and the last one has no next. */
  neighbours(slug: string): { previous?: CarDto; next?: CarDto } {
    const cars = this.cars();
    const place = cars.findIndex(({ card }) => card.slug === slug);
    return place < 0 ? {} : { previous: cars[place - 1], next: cars[place + 1] };
  }

  reload(): void {
    this.file.reload();
  }

  /** Asks the API for the prices of today, which wakes the database. So only configuring does it. */
  refresh(slug: string): Observable<LatestCar> {
    return this.repository.latest(slug).pipe(
      tap((answer) => {
        if (answer.state === 'here') {
          this.latest.update((cars) => new Map(cars).set(slug, answer.car));
        }
      }),
    );
  }
}
