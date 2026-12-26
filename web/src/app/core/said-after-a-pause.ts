import { linkedSignal, Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, Observable, tap } from 'rxjs';

/** So long after the last press or choice the visitor pauses, in ms. Before that a screen reader would stammer. */
const PAUSE_MS = 1000;

/**
 * What a quiet region says to a screen reader once the visitor pauses after something that they have done. Emptied before,
 * the region says the same words again.
 *
 * @param about What the words speak of. When it changes, they are over.
 */
export function saidAfterAPause(
  done: Observable<unknown>,
  words: () => string,
  about: () => unknown,
): Signal<string> {
  const said = linkedSignal<unknown, string>({ source: about, computation: () => '' });
  done
    .pipe(
      tap(() => said.set('')),
      debounceTime(PAUSE_MS),
      takeUntilDestroyed(),
    )
    .subscribe(() => said.set(words()));
  return said;
}
