import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  catchError,
  map,
  merge,
  Observable,
  of,
  repeat,
  share,
  takeUntil,
  takeWhile,
  timer,
} from 'rxjs';
import { getCar } from './api/functions';
import { CarDto, CreditDto, ShowroomDto } from './api/models';

/** The API's own answers, saved as one file by tools/make-catalogue.mjs. */
export interface Catalogue {
  showroom: ShowroomDto;
  cars: CarDto[];
  credits: CreditDto[];
}

/** What is known about a car in the database. The last word is "here", "gone", "used-up" or "gave-up". */
export type LatestCar =
  | { state: 'asking' }
  /** No answer yet, so the API or its database is most likely asleep. */
  | { state: 'waking' }
  /** The API is awake, and says that its database is not. */
  | { state: 'database-waking' }
  /** An error that can pass, so it asks again. */
  | { state: 'unreachable' }
  | { state: 'here'; car: CarDto; apiCommit: string }
  | { state: 'gone' }
  /** The free database sleeps until next month. */
  | { state: 'used-up' }
  | { state: 'gave-up' };

const slowAfter = 2_000;
const askAgainAfter = 10_000; // the same time that the API names in Retry-After
const giveUpAfter = 3 * 60_000;

/** Hides where the cars come from: from the file that belongs to this page, or from the API. */
@Injectable({ providedIn: 'root' })
export class CatalogueRepository {
  private readonly http = inject(HttpClient);

  /** Every car as it was when this page was made. It is there at once, whoever sleeps. */
  load(): Observable<Catalogue> {
    return this.http.get<Catalogue>('/catalogue/catalogue.json');
  }

  /**
   * One car as it is now. The question wakes the API and its database, so only configuring may ask it.
   * It says what it waits for, and asks again until it has an answer or three minutes are over.
   */
  latest(slug: string): Observable<LatestCar> {
    const answers = getCar(this.http, '', { slug }).pipe(
      map(({ body, headers }): LatestCar => {
        const apiCommit = headers.get('X-Api-Commit'); // only the API itself sends it
        return apiCommit ? { state: 'here', car: body, apiCommit } : { state: 'unreachable' };
      }),
      catchError((error: HttpErrorResponse) => of(meaningOf(error))),
      repeat({ delay: askAgainAfter }),
      share(),
    );

    return merge(
      of<LatestCar>({ state: 'asking' }),
      timer(slowAfter).pipe(
        map((): LatestCar => ({ state: 'waking' })),
        takeUntil(answers),
      ),
      answers,
      timer(giveUpAfter).pipe(map((): LatestCar => ({ state: 'gave-up' }))),
    ).pipe(takeWhile(({ state }) => !lastWords.has(state), true));
  }
}

const lastWords = new Set<LatestCar['state']>(['here', 'gone', 'used-up', 'gave-up']);

function meaningOf({ status, headers }: HttpErrorResponse): LatestCar {
  // Azure and Cloudflare have error pages of their own. Only the API describes a problem as data.
  if (headers.get('Content-Type')?.startsWith('application/problem+json')) {
    if (status === 404) {
      return { state: 'gone' };
    }
    if (status === 503) {
      return { state: headers.has('Retry-After') ? 'database-waking' : 'used-up' };
    }
  }
  return { state: 'unreachable' };
}
