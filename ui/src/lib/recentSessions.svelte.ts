// Where every open session was left: when it was last active, what the user wrote last and the
// account it runs on. The core reads it from the transcripts. The board of the start page and
// the boarding pass of a new session show it.
import type { Bridge, RecentSession } from './bridge';

export class RecentSessionsState {
  /** One entry per open session, the one active last first. */
  list = $state.raw<RecentSession[]>([]);

  readonly #bridge: Bridge;
  /** Counts the questions to the core: only the answer to the last one counts. */
  #asked = 0;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  async load(): Promise<void> {
    const asked = ++this.#asked;
    const list = await this.#bridge.loadRecentSessions().catch(() => null);
    if (list !== null && asked === this.#asked) this.list = list;
  }

  /** The account the session runs on, once it is known. */
  accountOf(sessionId: string): string | undefined {
    return this.list.find((recent) => recent.sessionId === sessionId)?.account;
  }
}
