import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { FileSizes } from '../../showroom/contract';
import { getCar } from './api/functions';
import { CarDto, CreditDto, ShowroomDto } from './api/models';
import { askUntilAnswered, NoAnswer, Waiting } from './ask-until-answered';

/** The API's own answers, saved as one file by tools/make-catalogue.mjs. */
export interface Catalogue {
  showroom: ShowroomDto;
  cars: CarDto[];
  credits: CreditDto[];
  /** How large the files below /models/ are. Only a finished build knows it (tools/pack-models.mjs). */
  sizes?: FileSizes;
}

/** What is known about a car in the database. */
export type LatestCar =
  Waiting | NoAnswer | { state: 'here'; car: CarDto; apiCommit: string } | { state: 'gone' };

/**
 * Whether the file holds what the pages count on: every list that they go through, with at least one bay, one car and
 * one view of each car, and the car of every bay. Where a part is missing altogether, this throws.
 */
function isComplete({ showroom, cars, credits }: Catalogue): boolean {
  const { bays } = showroom;
  const needed = [bays, cars, ...cars.map(({ views }) => views)];
  const lists = cars.flatMap(({ card, specs, optionGroups }) => [
    card.headline,
    specs,
    ...optionGroups.map(({ options }) => options),
  ]);
  return (
    needed.every(({ length }) => length > 0) &&
    [credits, ...lists].every((list) => Array.isArray(list)) &&
    bays.every(({ car }) => cars.some(({ card }) => card.slug === car.slug))
  );
}

/** Hides where the cars come from: from the file that belongs to this page, or from the API. */
@Injectable({ providedIn: 'root' })
export class CatalogueRepository {
  private readonly http = inject(HttpClient);

  /**
   * Every car as it was when this page was made. It is there at once, whoever sleeps. A file that lacks something counts
   * as one that did not come, which the page can say. Otherwise a page would stop in the middle and load for ever.
   */
  load(): Observable<Catalogue> {
    return this.http.get<Catalogue>('/catalogue/catalogue.json').pipe(
      tap((file) => {
        if (!isComplete(file)) {
          throw new Error('The catalogue file lacks something that the pages need.');
        }
      }),
    );
  }

  /** One car as it is now. The question wakes the API and its database, so only configuring may ask it. */
  latest(slug: string): Observable<LatestCar> {
    return askUntilAnswered(
      getCar(this.http, '', { slug }),
      ({ body, headers }): LatestCar => ({
        state: 'here',
        car: body,
        apiCommit: headers.get('X-Api-Commit') ?? '',
      }),
      ({ status }) => (status === 404 ? { state: 'gone' } : undefined),
    );
  }
}
