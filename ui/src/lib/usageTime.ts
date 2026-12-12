// When a limit starts anew, as the sidebar shows it: open (bars) and collapsed (rings) alike.
import type { Limit, Locale } from './bridge';

const formats = new Map<Locale, Intl.DateTimeFormat>();

/** The weekday and time the limit resets, in the user's language. */
export function resetsAt(limit: Limit, locale: Locale): string {
  let format = formats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    formats.set(locale, format);
  }

  return format.format(new Date(limit.resetsAtSeconds * 1000));
}
