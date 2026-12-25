import { formatDate } from '@angular/common';

/** A day as text, "3 Nov 2026", where the visitor is. */
export const dayOf = (time: string): string => formatDate(time, 'd MMM y', 'en-US');

/**
 * When Azure gives the database its next free amount, "1 January": short links stop once a month's is used up. Its
 * months begin at midnight in UTC. The two words stay in one line.
 */
export function nextMonth(): string {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return formatDate(first, 'd\u00a0MMMM', 'en-US', 'UTC');
}
