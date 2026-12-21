// The start of Tower: a departure board stands in the window while the first things are read,
// and three sheets in Tower's colours sweep it away once the window behind it is complete.
// What the board knows lives here; StartBoard draws it.

import { MOTION_MEDIUM, MOTION_SLOW } from './motion';

/** What Tower reads before its window shows, one row of the board each. */
export const START_PARTS = ['projects', 'sessions', 'limits', 'conflicts', 'favorites'] as const;
export type StartPart = (typeof START_PARTS)[number];

/**
 * Where the board is: it waits for its rows, says that the start is cleared, is swept away,
 * and is gone.
 */
export type StartPhase = 'boarding' | 'cleared' | 'leaving' | 'gone';

/** How long the board stands at least, so its rows are written before it goes. */
const SHOWN_AT_LEAST = 900;
/** How long "cleared" stands before the sheets come. */
const CLEARED_FOR = 700;
/** How many sheets sweep through the window, and how far one starts behind the other. */
export const SHEETS = 3;
export const SHEET_GAP = 90;

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class StartState {
  #ready = $state<StartPart[]>([]);
  #phase = $state<StartPhase>('boarding');
  readonly #since = Date.now();

  get phase(): StartPhase {
    return this.#phase;
  }

  isReady(part: StartPart): boolean {
    return this.#ready.includes(part);
  }

  /** One part is read: its row says so. */
  ready(part: StartPart): void {
    if (!this.isReady(part)) this.#ready.push(part);
  }

  /**
   * Everything is read and the window stands behind the board: the board clears the start
   * and is swept away. Done when nothing of it is left to see.
   */
  async finish(): Promise<void> {
    // The last row had its moment, even if everything was read at once.
    await pause(Math.max(MOTION_MEDIUM, SHOWN_AT_LEAST - (Date.now() - this.#since)));
    this.#phase = 'cleared';
    await pause(CLEARED_FOR);
    this.#phase = 'leaving';
    await pause(MOTION_SLOW + (SHEETS - 1) * SHEET_GAP);
    this.#phase = 'gone';
  }
}

/**
 * Whether Tower starts with the board. Not for someone who asked the system for less motion,
 * and outside the Tauri window (browser, screenshots) only if the address asks with `?intro`:
 * a picture of the window must not show the board instead.
 */
export function showsIntro(where: {
  insideTauri: boolean;
  search: string;
  lessMotion: boolean;
}): boolean {
  if (where.lessMotion) return false;
  return where.insideTauri || /[?&]intro(=|&|$)/.test(where.search);
}
