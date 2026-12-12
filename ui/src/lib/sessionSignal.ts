// What a session shows as its state in the side bar.
import type { Session, SessionState, TextKey } from './bridge';
import type { FileConflictsState } from './fileConflicts.svelte';
import type { Translate } from './i18n';

/** A session's state, or that only its work in the background is still running. */
export type SessionSignal = SessionState | 'background';

/**
 * The user is next, but subagents or shells of the session still run: that is shown as
 * work in the background, not as a session that waits for the user.
 */
export function signalOf(session: Session): SessionSignal {
  if (session.state === 'yourTurn' && session.background.length > 0) return 'background';
  return session.state;
}

const SIGNAL_TEXTS: Record<SessionSignal, TextKey> = {
  background: 'sessions.state.background',
  resting: 'sessions.state.resting',
  working: 'sessions.state.working',
  yourTurn: 'sessions.state.your_turn',
  needsYou: 'sessions.state.needs_you',
  inTerminal: 'sessions.state.in_terminal',
};

/** The text that names the signal. */
export function signalText(signal: SessionSignal): TextKey {
  return SIGNAL_TEXTS[signal];
}

/** The names of the sessions that write to the same files as this one, or `null`. */
export function conflictText(
  conflicts: FileConflictsState,
  session: Session,
  t: Translate,
): string | null {
  const conflict = conflicts.of(session.id);
  if (conflict === null) return null;

  const names = conflict.others.map((other) => other.title ?? t('sessions.untitled'));
  return t('sessions.conflict', { sessions: names.join(', ') });
}
