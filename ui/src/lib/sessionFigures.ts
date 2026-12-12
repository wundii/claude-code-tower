// The figures of a session as they are shown: how full its context is and what it has cost.
import type { Locale, SessionDetails } from './bridge';

/** From here on the context is nearly full. */
export const CONTEXT_HIGH_PERCENT = 80;

/** How full the context is, in percent, or `null` if that is not known yet. */
export function contextPercent(details: SessionDetails): number | null {
  if (details.contextTokens == null || !details.contextWindow) return null;

  return Math.min(100, Math.round((details.contextTokens / details.contextWindow) * 100));
}

/** What the session has cost, or `null` if that is not known yet. */
export function costText(details: SessionDetails, locale: Locale): string | null {
  if (details.costMilliUsd == null) return null;

  // Claude Code counts the cost in US dollars.
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(
    details.costMilliUsd / 1000,
  );
}
