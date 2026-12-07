// What a session shows as its state in the side bar.
import type { Session, SessionState } from './bridge';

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
