import { formatDate } from '@angular/common';
import { NoAnswer, Waiting } from '../data/ask-until-answered';

/**
 * What a page says while it waits for the database, or why it stopped (milestone 8 of PLAN.md). Nothing at first,
 * because a database that is awake answers within a moment.
 */
export function waitingWords(state: (Waiting | NoAnswer)['state']): string {
  switch (state) {
    case 'asking':
      return '';
    case 'waking':
    case 'database-waking':
      return 'Waking the database, this can take two minutes.';
    case 'unreachable':
      return 'The API does not answer yet. Trying again.';
    case 'used-up':
      return `The database is off until ${firstOfNextMonth()}, because its free month is used up.`;
    case 'gave-up':
      return 'The API does not answer.';
  }
}

/** When Azure gives the database its next free amount, "1 January". Its months begin at midnight in UTC. */
function firstOfNextMonth(): string {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return formatDate(first, 'd MMMM', 'en-US', 'UTC');
}
