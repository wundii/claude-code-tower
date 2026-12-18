// How wide the list of a session's views is (spec 0019, G5). Timeline, files and commands
// share one width, so that the line between list and detail stays where the user put it.
// A thing of the display: the UI keeps it itself. Another list with a width of its own, like
// the files of a merge request, keeps it under another name.
import { KEEPS_NOTHING, type Kept } from './kept';

export const VIEW_LIST_MIN = 200;
export const VIEW_LIST_MAX = 900;
const START = 380;
/** The name the width is kept under. */
const KEPT_NAME = 'view-list-width';

function inRange(width: number): boolean {
  return width >= VIEW_LIST_MIN && width <= VIEW_LIST_MAX;
}

export class ViewListWidthState {
  #width = $state(START);
  readonly #kept: Kept;
  readonly #name: string;

  /** `kept` is where the width survives a restart, under `name`. */
  constructor(kept: Kept = KEEPS_NOTHING, name = KEPT_NAME, start = START) {
    this.#kept = kept;
    this.#name = name;
    this.#width = start;
    const width = Number(kept.read(name));
    // What cannot be read, or lies outside what the line allows, counts as the start width.
    if (inRange(width)) this.#width = width;
  }

  get width(): number {
    return this.#width;
  }

  resize(width: number): void {
    this.#width = Math.max(VIEW_LIST_MIN, Math.min(VIEW_LIST_MAX, width));
    this.#kept.write(this.#name, `${this.#width}`);
  }
}
