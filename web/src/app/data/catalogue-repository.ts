import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { getCar } from './api/functions';
import { CarDto, CreditDto, ShowroomDto } from './api/models';
import { askUntilAnswered, NoAnswer, Waiting } from './ask-until-answered';

/** The API's own answers, saved as one file by tools/make-catalogue.mjs. */
export interface Catalogue {
  showroom: ShowroomDto;
  cars: CarDto[];
  credits: CreditDto[];
}

/** What is known about a car in the database. */
export type LatestCar =
  Waiting | NoAnswer | { state: 'here'; car: CarDto; apiCommit: string } | { state: 'gone' };

/** Hides where the cars come from: from the file that belongs to this page, or from the API. */
@Injectable({ providedIn: 'root' })
export class CatalogueRepository {
  private readonly http = inject(HttpClient);

  /** Every car as it was when this page was made. It is there at once, whoever sleeps. */
  load(): Observable<Catalogue> {
    return this.http.get<Catalogue>('/catalogue/catalogue.json');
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
