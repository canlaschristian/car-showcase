import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { getBuild, saveBuild } from './api/functions';
import { BuildDto, HttpValidationProblemDetails, SaveBuildRequest } from './api/models';
import { askUntilAnswered, NoAnswer, Waiting } from './ask-until-answered';

/** What is known about a build on its way into the database. */
export type Saving =
  | Waiting
  | NoAnswer
  | { state: 'saved'; build: BuildDto }
  /** This visitor has saved ten builds within a minute. */
  | { state: 'limit' }
  /** The car cannot be saved like this, most likely because it has changed since this page was made. */
  | { state: 'refused'; why: string };

/** What is known about the build behind a short link. */
export type Opening =
  Waiting | NoAnswer | { state: 'here'; build: BuildDto } | { state: 'unknown' };

/** Saves builds in the database, and gets them out again. Both wake the API and its database. */
@Injectable({ providedIn: 'root' })
export class BuildRepository {
  private readonly http = inject(HttpClient);

  /**
   * Saves a build. Every try sends the same id, which the page makes, with the same build. So the database holds it
   * once, also when it got there and only the answer was lost.
   */
  save(id: string, build: SaveBuildRequest): Observable<Saving> {
    return askUntilAnswered(
      saveBuild(this.http, '', { id, body: build }),
      ({ body }): Saving => ({ state: 'saved', build: body }),
      refusalOf,
    );
  }

  open(shareCode: string): Observable<Opening> {
    return askUntilAnswered(
      getBuild(this.http, '', { shareCode }),
      ({ body }): Opening => ({ state: 'here', build: body }),
      ({ status }) => (status === 404 ? { state: 'unknown' } : undefined),
    );
  }
}

function refusalOf({ status, error }: HttpErrorResponse): Saving | undefined {
  if (status === 429) {
    return { state: 'limit' };
  }
  if (status === 400 || status === 409) {
    const { errors, title } = (error ?? {}) as HttpValidationProblemDetails;
    return {
      state: 'refused',
      why:
        Object.values(errors ?? {})
          .flat()
          .join(' ') ||
        (title ?? ''),
    };
  }
  return undefined;
}
