// The search in a shown file: the text, how many places it stands at, and which of them is
// the current one. The file's view finds and marks the places.

export class FileSearchState {
  /** The bar is open. */
  shown = $state(false);
  query = $state('');
  /** The place shown, counted from 0. */
  position = $state(0);
  /** How many places there are. */
  total = $state(0);
  /** Counts up each time the search is asked for, so that the field gets the keyboard. */
  asked = $state(0);

  /** Opens the bar, with `query` in the field if there is one. */
  show(query = ''): void {
    if (query.trim() !== '') this.type(query);
    this.shown = true;
    this.asked += 1;
  }

  close(): void {
    this.shown = false;
  }

  type(query: string): void {
    this.query = query;
    this.position = 0;
  }

  /** To the next place (`1`) or the previous one (`-1`), round at the ends. */
  step(by: number): void {
    if (this.total === 0) return;
    this.position = (this.position + by + this.total) % this.total;
  }

  /** The view found this many places. */
  found(total: number): void {
    this.total = total;
    if (this.position >= total) this.position = 0;
  }
}
