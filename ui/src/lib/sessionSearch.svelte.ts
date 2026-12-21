// The search bar of the console as the UI shows it: whether it is open, what the user typed,
// what is searched and which hit is the current one. The hits themselves are worked out
// from the conversation that is shown.

import { stepped, type SearchLens } from './sessionSearch';

export class SessionSearchState {
  /** The bar is open. */
  shown = $state(false);
  /** What the user typed. */
  query = $state('');
  lens = $state<SearchLens>('all');
  /** How many hits the conversation that is shown has. The console counts them. */
  total = $state(0);
  /** The place of the current hit among the hits, from 0. */
  position = $state(0);
  /**
   * The text the hit to start at must hold, or `null` to start at the first hit in view.
   * Set when the search over all sessions opened the bar for one of its hits.
   */
  wanted = $state<string | null>(null);
  /** Counts how often the bar was asked for, so its field takes the keyboard each time. */
  asked = $state(0);

  /**
   * Opens the bar. With a `query` it searches the whole conversation for that text at once,
   * and starts at the hit that holds `wanted`, if one does.
   */
  open(query?: string, wanted?: string): void {
    if (query !== undefined) {
      this.query = query;
      this.lens = 'all';
    }
    this.wanted = wanted ?? null;
    this.shown = true;
    this.asked += 1;
  }

  close(): void {
    this.shown = false;
    this.wanted = null;
  }

  /** Types a text: the search starts anew. */
  type(query: string): void {
    this.query = query;
    this.wanted = null;
  }

  /** Looks at another part of the conversation. */
  look(lens: SearchLens): void {
    this.lens = lens;
    this.wanted = null;
  }

  /** Goes to the hit after (`1`) or before (`-1`) the current one of `total` hits. */
  step(by: 1 | -1, total: number): void {
    this.position = stepped(this.position, total, by);
  }
}
