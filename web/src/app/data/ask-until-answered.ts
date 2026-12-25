import { HttpErrorResponse } from '@angular/common/http';
import {
  catchError,
  defer,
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
import { StrictHttpResponse } from './api/strict-http-response';

/** Nobody has answered yet, and the page still asks. */
export type Waiting =
  | { state: 'asking' }
  /** No answer yet, so the API or its database is most likely asleep. */
  | { state: 'waking' }
  /** The API is awake, and says that its database is not. */
  | { state: 'database-waking' }
  /** An error that can pass, so it asks again. */
  | { state: 'unreachable' };

/**
 * More saves within a minute than the API allows. What the page sends again while the database wakes up counts too, so
 * the visitor may have asked for the short links of only three cars. A save that the limit refuses does not count
 * itself, so one of the next gets through within a minute, and the page still asks.
 */
export interface Limit {
  state: 'limit';
}

/** Nobody is going to answer now. */
export type NoAnswer =
  /** The free database sleeps until next month. */
  { state: 'used-up' } | { state: 'gave-up' };

const slowAfter = 2_000;
/** From one question to the next. */
const askAgainAfter = 10_000;
/**
 * After an answer that took longer than that. The API asks for ten seconds in Retry-After, which counts from its
 * answer. But by then Azure has held the question for about 16 s, and the database may just have woken up.
 */
const leastPause = 1_000;
const giveUpAfter = 3 * 60_000;

const waiting = new Set<string>([
  'asking',
  'waking',
  'database-waking',
  'unreachable',
  'limit',
] satisfies (Waiting | Limit)['state'][]);

/** Whether the page still asks. */
export const isWaiting = ({ state }: { state: string }) => waiting.has(state);

/**
 * Asks the API, which may be asleep together with its database. It says what it waits for, and asks the same again
 * until it has an answer or three minutes are over.
 *
 * @param meaningOf What an answer of the API means.
 * @param refusalOf What an error means that the API describes itself. Nothing for one that can pass.
 */
export function askUntilAnswered<Body, Answer extends { state: string }>(
  question: Observable<StrictHttpResponse<Body>>,
  meaningOf: (answer: StrictHttpResponse<Body>) => Answer,
  refusalOf: (error: HttpErrorResponse) => Answer | undefined,
): Observable<Answer | Waiting | NoAnswer> {
  type Known = Answer | Waiting | NoAnswer;
  let askedAt = 0;
  const answers = defer(() => {
    askedAt = performance.now();
    return question;
  }).pipe(
    map((answer): Known =>
      // Only the API itself sends its commit.
      answer.headers.has('X-Api-Commit') ? meaningOf(answer) : { state: 'unreachable' },
    ),
    catchError((error: HttpErrorResponse) =>
      // Azure and Cloudflare have error pages of their own. Only the API describes a problem as data.
      of<Known>(
        (error.headers.get('Content-Type')?.startsWith('application/problem+json') &&
          (sleepOf(error) ?? refusalOf(error))) || { state: 'unreachable' },
      ),
    ),
    repeat({
      delay: () => timer(Math.max(askedAt + askAgainAfter - performance.now(), leastPause)),
    }),
    share(),
  );

  return merge(
    of<Known>({ state: 'asking' }),
    timer(slowAfter).pipe(
      map((): Known => ({ state: 'waking' })),
      takeUntil(answers),
    ),
    answers,
    timer(giveUpAfter).pipe(map((): Known => ({ state: 'gave-up' }))),
  ).pipe(takeWhile((known) => isWaiting(known), true));
}

/** A 503 of the API is always about the database. */
function sleepOf({ status, headers }: HttpErrorResponse): Waiting | NoAnswer | undefined {
  return status === 503
    ? { state: headers.has('Retry-After') ? 'database-waking' : 'used-up' }
    : undefined;
}
