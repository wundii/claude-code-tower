// When a commit was made, in words (spec 0021, L2).

import type { Locale } from './bridge';

/** The day and the time, or only the time if it was today. */
export function commitTime(atSeconds: number, locale: Locale, now = new Date()): string {
  const at = new Date(atSeconds * 1000);
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  const day: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
  const today = at.toDateString() === now.toDateString();

  return new Intl.DateTimeFormat(locale, today ? time : { ...day, ...time }).format(at);
}
