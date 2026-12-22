import { formatDate } from '@angular/common';

/** A day as text, "3 November 2026", where the visitor is. */
export const dayOf = (time: string): string => formatDate(time, 'd MMMM y', 'en-US');
