import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable, tap } from 'rxjs';
import { BayDto, CarDto, CreditDto } from './api/models';
import { CatalogueRepository, LatestCar } from './catalogue-repository';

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

  /** Why the file did not come. Empty while it may still come, and once it is here. */
  readonly cause = this.file.error;

  /**
   * In the order of the bays. A car keeps the model of the file, which came online together with this page: during a
   * deploy the API already names the next one before its files are there.
   */
  readonly cars = computed<readonly CarDto[]>(() => {
    const cars = this.file.hasValue() ? this.file.value().cars : [];
    return cars.map((car) => {
      const { slug, assetFolder } = car.card;
      const latest = this.latest().get(slug);
      return latest ? { ...latest, card: { ...latest.card, assetFolder } } : car;
    });
  });

  /** Which car stands where in the hall. The anchor is the name of a place in the file of the hall. */
  readonly bays = computed<readonly BayDto[]>(() => {
    const bays = this.file.hasValue() ? this.file.value().showroom.bays : [];
    return bays.map((bay) => ({ ...bay, car: this.find(bay.car.slug)?.card ?? bay.car }));
  });

  /** How large the files of the models are, for the loading bar. Empty where no build has written it down. */
  readonly sizes = computed(() => (this.file.hasValue() ? this.file.value().sizes : undefined));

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

  reload(): void {
    this.file.reload();
  }

  /**
   * Asks the API for the prices of today, which wakes the database. So only configuring does it. An API of an earlier
   * version can lack something that this page needs. Then the car stays as the file has it.
   */
  refresh(slug: string): Observable<LatestCar> {
    return this.repository.latest(slug).pipe(
      tap((answer) => {
        if (answer.state === 'here' && hasFieldsOf(this.find(slug), answer.car)) {
          this.latest.update((cars) => new Map(cars).set(slug, answer.car));
        }
      }),
    );
  }
}

/**
 * Whether an answer has every field that the car of the file has, also deep inside. The file holds answers of the API that
 * came online with this page, and the entries of each list all have the same fields.
 */
function hasFieldsOf(file: unknown, answer: unknown): boolean {
  if (Array.isArray(file)) {
    return (
      Array.isArray(answer) &&
      (file.length === 0 || answer.every((each) => hasFieldsOf(file[0], each)))
    );
  }
  if (typeof file !== 'object' || file === null) {
    return true;
  }
  return (
    typeof answer === 'object' &&
    answer !== null &&
    Object.entries(file).every(
      ([name, value]) =>
        name in answer && hasFieldsOf(value, (answer as Record<string, unknown>)[name]),
    )
  );
}
