import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, exhaustMap, map, Observable, of, takeUntil, takeWhile, timer } from 'rxjs';

export type PartState = 'checking' | 'ok' | 'waking' | 'unreachable' | 'unknown';

/** What the API answers. */
interface Status {
  api: 'ok';
  database: 'ok' | 'waking' | 'unreachable';
  commit: string;
}

type Answer = Status | 'failed' | 'none yet';

/** After this time without an answer the API is most likely asleep. Starting it takes about 20 seconds. */
const slowAfter = 2_000;
const askAgainAfter = 5_000;
const giveUpAfter = 3 * 60_000;

/**
 * Knows whether the API and its database are awake. It asks until both are, and then never again:
 * every further question would keep the database awake and use up its free hours.
 */
@Injectable({ providedIn: 'root' })
export class StatusStore {
  private readonly http = inject(HttpClient);

  private readonly slow = after(slowAfter);
  private readonly gaveUp = after(giveUpAfter);

  private readonly answer = toSignal<Answer, Answer>(
    timer(0, askAgainAfter).pipe(
      exhaustMap(() => this.ask()),
      takeWhile((answer) => answer === 'failed' || answer.database !== 'ok', true),
      takeUntil(timer(giveUpAfter)),
    ),
    { initialValue: 'none yet' },
  );

  private readonly parts = computed<{ api: PartState; database: PartState }>(() => {
    const answer = this.answer();

    if (answer === 'failed' || (answer === 'none yet' && this.gaveUp())) {
      return { api: 'unreachable', database: 'unknown' };
    }
    if (answer === 'none yet') {
      return { api: this.slow() ? 'waking' : 'checking', database: 'checking' };
    }
    const neverWokeUp = answer.database === 'waking' && this.gaveUp();
    return { api: 'ok', database: neverWokeUp ? 'unreachable' : answer.database };
  });

  readonly api = computed(() => this.parts().api);
  readonly database = computed(() => this.parts().database);

  readonly apiCommit = computed(() => {
    const answer = this.answer();
    return typeof answer === 'string' ? null : answer.commit;
  });

  private ask(): Observable<Status | 'failed'> {
    return this.http.get<unknown>('/api/v1/status').pipe(
      map((body) => (isStatus(body) ? body : 'failed')),
      catchError(() => of('failed' as const)),
    );
  }
}

/** Turns true once this time has passed. */
function after(milliseconds: number): Signal<boolean> {
  return toSignal(timer(milliseconds).pipe(map(() => true)), { initialValue: false });
}

/** Something on the way may answer with a page or an error of its own, so the answer is checked. */
function isStatus(body: unknown): body is Status {
  const status = body as Partial<Status> | null;
  return (
    status?.api === 'ok' &&
    ['ok', 'waking', 'unreachable'].includes(status.database ?? '') &&
    typeof status.commit === 'string'
  );
}
