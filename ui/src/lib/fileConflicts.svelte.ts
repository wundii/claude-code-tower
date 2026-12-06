// Which sessions write to the same files as another one, for the mark in the side bar. The
// core works it out; this only keeps the answer and asks again when it may have changed.

import type { Bridge, Session, SessionConflict } from './bridge';

export class FileConflictsState {
  list = $state<SessionConflict[]>([]);

  readonly #bridge: Bridge;
  /** The state each session had when it was last heard of. */
  // A plain object: nothing is drawn from it.
  readonly #seenStates: Record<string, Session['state'] | undefined> = {};
  /** Counts the questions to the core, so a late answer does not replace a newer one. */
  #asked = 0;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** The conflict of the session, or `null` if it is in nobody's way. */
  of(sessionId: string): SessionConflict | null {
    return this.list.find((conflict) => conflict.sessionId === sessionId) ?? null;
  }

  async load(): Promise<void> {
    const asked = ++this.#asked;
    const list = await this.#bridge.loadFileConflicts();
    if (asked !== this.#asked) return;

    this.list = list;
  }

  /** These sessions are known already: their next change does not make them new. */
  remember(sessions: Session[]): void {
    for (const session of sessions) this.#seenStates[session.id] = session.state;
  }

  /** A session was opened or changed. Files are written while a session works, so the core
   *  is asked again when one is new or has just stopped working. */
  async sessionChanged(session: Session): Promise<void> {
    const before = this.#seenStates[session.id];
    this.#seenStates[session.id] = session.state;

    const isNew = before === undefined;
    const stoppedWorking = before === 'working' && session.state !== 'working';
    if (isNew || stoppedWorking) await this.load();
  }

  /** A session was closed: it is in nobody's way any more. */
  async sessionClosed(sessionId: string): Promise<void> {
    delete this.#seenStates[sessionId];
    await this.load();
  }
}
