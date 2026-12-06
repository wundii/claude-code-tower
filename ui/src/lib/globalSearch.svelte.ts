// The search over all sessions as its dialog shows it: what the user typed and what the core
// found for it. The core does the searching.

import type { Bridge, SearchHit, SearchResult, SessionHits } from './bridge';

/** How long the search waits after a key, in milliseconds, so it does not run per letter. */
export const SEARCH_DELAY = 250;

/** A hit the user picked: its session, the hit itself and the text that was searched for. */
export type PickedHit = { session: SessionHits; hit: SearchHit; query: string };

/** The text of a hit with what stands around it, as one line. */
export function excerptOf(hit: SearchHit): string {
  return `${hit.before}${hit.found}${hit.after}`;
}

/** What showing a picked hit needs of the rest of the UI. */
export type ShowsPicked = {
  projects: { select(path: string): void };
  sessions: {
    openFound(found: {
      projectPath: string;
      sessionId: string;
      title: string;
      account: string;
    }): Promise<void>;
  };
  search: { open(query?: string, wanted?: string): void };
};

/**
 * Shows a picked hit: its project and its session, the one open in Tower or else the earlier
 * one taken up. Unless the hit is the title, the search in the conversation opens at it.
 */
export async function showPicked(picked: PickedHit, shows: ShowsPicked): Promise<void> {
  shows.projects.select(picked.session.projectPath);
  await shows.sessions.openFound(picked.session);

  if (picked.hit.who !== 'title') shows.search.open(picked.query, excerptOf(picked.hit));
}

export class GlobalSearchState {
  /** The dialog is open. */
  shown = $state(false);
  /** What the user typed. */
  query = $state('');
  /** Tool calls are searched, too. */
  withTools = $state(false);
  /** What the core found for the text, or `null` before the first answer. */
  result = $state.raw<SearchResult | null>(null);
  /** An answer of the core is on its way. */
  searching = $state(false);
  /** The last search failed. */
  failed = $state(false);

  readonly #bridge: Bridge;
  readonly #onPick: (picked: PickedHit) => void;
  readonly #delay: number;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts the searches, so a late answer to an earlier text is dropped. */
  #asked = 0;

  /** `onPick` is told which hit the user picked, after the dialog has closed. */
  constructor(bridge: Bridge, onPick: (picked: PickedHit) => void, delay = SEARCH_DELAY) {
    this.#bridge = bridge;
    this.#onPick = onPick;
    this.#delay = delay;
  }

  /** Opens the dialog with the text of the last time. */
  open(): void {
    this.shown = true;
  }

  close(): void {
    this.shown = false;
  }

  /** Types a text. The search starts once the user pauses. */
  type(query: string): void {
    this.query = query;
    this.#searchSoon();
  }

  /** Searches the tool calls, too, or leaves them out again. */
  includeTools(withTools: boolean): void {
    this.withTools = withTools;
    this.#searchSoon();
  }

  /** Closes the dialog and hands on the hit the user picked. */
  pick(session: SessionHits, hit: SearchHit): void {
    this.close();
    this.#onPick({ session, hit, query: this.query.trim() });
  }

  #searchSoon(): void {
    clearTimeout(this.#timer);
    this.searching = true;
    this.#timer = setTimeout(() => void this.#search(), this.#delay);
  }

  async #search(): Promise<void> {
    const asked = ++this.#asked;

    let result: SearchResult | null = null;
    try {
      result = await this.#bridge.searchSessions(this.query, this.withTools);
    } catch {
      // The dialog says that the search failed.
    }

    // The user may have typed on in the meantime.
    if (asked !== this.#asked) return;

    this.result = result;
    this.failed = result === null;
    this.searching = false;
  }
}
