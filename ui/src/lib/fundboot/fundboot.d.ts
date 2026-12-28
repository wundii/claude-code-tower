// What Tower knows of the game (spec 0050). The game itself is plain JavaScript.

/** How things stand with Claude, in the terms of the game. */
export interface ClaudeInGame {
  /** Claude works, asks something or is done. The bell on the jetty rings for the last two. */
  app: 'work' | 'ask' | 'done';
  /** How many minutes of the five hours of the limit are over: the way of the moon. */
  clock: number;
  /** How much of the limit is used, from 0 to 100: the pile of wood. */
  used: number;
  /** How many of the six lanterns on the jetty burn. */
  prog: number;
}

/** What the game needs from the outside. */
export interface GameHost {
  /** What it starts with, written as the query of an address. */
  start: string;
  /** What the user reached before, as `save` got it. `null` for a new game. */
  saved: string | null;
  /** The bell does not ring for how things stand at the start. */
  quiet: boolean;
  /** The element that hears the keys. */
  keys: HTMLElement;
  /** The dialog was closed while the game was still starting. It then never gets ready. */
  calledOff(): boolean;
  save(state: string): void;
  /** Hears what the game says, for screen readers. */
  tell(text: string): void;
}

export interface RunningGame {
  set(claude: Partial<ClaudeInGame>): void;
  /** Entries of items.js the game leaves out, and why. */
  problems: string[];
  stop(): void;
}

/**
 * Starts the game in a canvas of 480 by 270 pixels. It paints its world first, in slices between
 * which the window goes on.
 */
export function startFundboot(canvas: HTMLCanvasElement, host: GameHost): Promise<RunningGame>;
