// The wall of flaps behind the start of Tower (StartBoard): which flap shows what, and when it
// turns to something else. It only knows time and places; flapWallPaint.ts draws it.

import { START_PARTS, type StartPart } from './start.svelte';

/** What a word on the board means, and with that its colour. */
export type Tone = 'number' | 'name' | 'loading' | 'ready' | 'call';

/** What one flap can show. `art` is its piece of the name or of a label, which span many flaps. */
export type Face =
  | { kind: 'blank' }
  | { kind: 'art' }
  | { kind: 'letter'; letter: string; tone: Tone }
  | { kind: 'lamp'; tone: Tone; low: boolean };

export interface Turn {
  time: number;
  length: number;
  to: Face;
}

export interface Flap {
  column: number;
  row: number;
  turns: Turn[];
}

/** The words of the board, already translated. */
export interface WallWords {
  numbers: Record<StartPart, string>;
  names: Record<StartPart, string>;
  loading: string;
  ready: string;
  boarding: string;
  cleared: string;
}

export const BLANK: Face = { kind: 'blank' };
const ART: Face = { kind: 'art' };

/** What the board takes of the wall from top to bottom: name, a gap, labels, one row per part. */
const MARK_ROWS = 5;
const LABEL_ROW = MARK_ROWS + 1;
const FIRST_ROW = LABEL_ROW + 1;
export const BOARD_ROWS = FIRST_ROW + START_PARTS.length;
/** The empty flaps between two columns of the board. */
const COLUMN_GAP = 2;

/** One turn of a flap, and one of a flap that only leafs on to the next letter. */
const TURN = 150;
const LEAF = 60;
/** How far a flap turns behind the one to its left, and a row behind the one above it. */
const FLAP_GAP = 20;
const ROW_GAP = 45;
/** When the first row is written, and how long a row stands at least before it can be ready. */
const FIRST_WRITTEN = 120;
const WRITTEN_FOR = 280;
/** The beat of a row that is still being read: its lamp blinks and its word turns over. */
const BEAT = 1200;

const ALPHABET = 'ABCDEFGHIKLMNOPRSTUVWZ';

function longest(...words: string[]): number {
  return Math.max(...words.map((word) => [...word].length));
}

/** The last turn that has begun, or -1. */
export function currentTurn(flap: Flap, time: number): number {
  let turn = flap.turns.length - 1;
  while (turn >= 0 && (flap.turns[turn]?.time ?? 0) > time) turn -= 1;
  return turn;
}

export class FlapWall {
  readonly flaps: Flap[];
  /** Where the board lies in the wall. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  /** The places of what spans several flaps, for the one who draws it. */
  readonly mark: { column: number; row: number; columns: number; rows: number };
  readonly labels: { row: number; number: number; name: number; state: number };

  readonly #callColumn: number;
  readonly #stateLength: number;
  readonly #ready = new Set<StartPart>();
  /** When the next beat of each row is due. */
  readonly #beats = new Map<StartPart, number>();

  constructor(
    readonly columns: number,
    readonly rows: number,
    readonly words: WallWords,
  ) {
    this.flaps = Array.from({ length: columns * rows }, (_, index) => ({
      column: index % columns,
      row: Math.floor(index / columns),
      turns: [],
    }));

    const numberLength = longest(...Object.values(words.numbers));
    const nameLength = longest(...Object.values(words.names));
    this.#stateLength = longest(words.loading, words.ready);
    const callLength = longest(words.boarding, words.cleared);

    const name = numberLength + COLUMN_GAP;
    // The lamp stands before the status, with one flap between them.
    const state = name + nameLength + COLUMN_GAP + 2;
    this.width = state + this.#stateLength;
    this.left = Math.floor((columns - this.width) / 2);
    this.top = Math.floor((rows - BOARD_ROWS) / 2);
    this.#callColumn = this.left + this.width - callLength;
    this.mark = {
      column: this.left,
      row: this.top,
      columns: this.width - callLength - 1,
      rows: MARK_ROWS,
    };
    this.labels = {
      row: this.top + LABEL_ROW,
      number: this.left,
      name: this.left + name,
      state: this.left + state,
    };

    this.#writeBoard();
  }

  /** A part is read: its row turns to "ready", but not before it was written. */
  ready(part: StartPart, time: number): void {
    if (this.#ready.has(part)) return;
    this.#ready.add(part);
    const from = Math.max(time, this.#writtenAt(part) + WRITTEN_FOR);
    const row = this.#rowOf(part);
    this.#turn(this.labels.state - 2, row, from, { kind: 'lamp', tone: 'ready', low: false });
    this.#write(this.labels.state, row, this.words.ready, 'ready', from, 2, this.#stateLength);
  }

  /** The start is cleared: the head says so. */
  clear(time: number): void {
    const length = this.left + this.width - this.#callColumn;
    this.#write(this.#callColumn, this.#callRow, this.words.cleared, 'call', time, 2, length);
  }

  /** Keeps the rows that are still being read moving. */
  advance(time: number): void {
    for (const [part, due] of this.#beats) {
      if (this.#ready.has(part) || time < due) continue;
      const row = this.#rowOf(part);
      const lamp = this.labels.state - 2;
      this.#turn(lamp, row, due, { kind: 'lamp', tone: 'loading', low: true }, 1);
      this.#turn(lamp, row, due + BEAT / 2, { kind: 'lamp', tone: 'loading', low: false }, 1);
      [...this.words.loading].forEach((letter, index) =>
        this.#turn(this.labels.state + index, row, due + index * 2 * FLAP_GAP, {
          kind: 'letter',
          letter,
          tone: 'loading',
        }),
      );
      this.#beats.set(part, due + BEAT);
    }
  }

  /** What stands in a row of the board at that time, turns that are under way not counted. */
  read(row: number, time: number): string {
    return this.flaps
      .slice((this.top + row) * this.columns, (this.top + row + 1) * this.columns)
      .map((flap) => {
        const face = flap.turns.filter((turn) => turn.time + turn.length <= time).at(-1)?.to;
        return face?.kind === 'letter' ? face.letter : ' ';
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }

  get #callRow(): number {
    return this.top + MARK_ROWS - 2;
  }

  #rowOf(part: StartPart): number {
    return this.top + FIRST_ROW + START_PARTS.indexOf(part);
  }

  #writtenAt(part: StartPart): number {
    return FIRST_WRITTEN + START_PARTS.indexOf(part) * ROW_GAP;
  }

  /** The board comes empty and writes itself: the name in one wave, then row by row. */
  #writeBoard(): void {
    const { mark, labels, words } = this;
    for (let row = 0; row < mark.rows; row += 1) {
      for (let column = 0; column < mark.columns; column += 1) {
        // Slanted like the name itself.
        const behind = column + (mark.rows - row) * 0.3;
        this.#turn(mark.column + column, mark.row + row, behind * FLAP_GAP, ART);
      }
    }
    for (let column = 0; column < this.width; column += 1) {
      this.#turn(this.left + column, labels.row, FIRST_WRITTEN + (column * FLAP_GAP) / 2, ART);
    }
    this.#write(this.#callColumn, this.#callRow, words.boarding, 'call', FIRST_WRITTEN, 3);

    for (const part of START_PARTS) {
      const row = this.#rowOf(part);
      const time = this.#writtenAt(part);
      this.#write(labels.number, row, words.numbers[part], 'number', time, 2);
      this.#write(labels.name, row, words.names[part], 'name', time, 3);
      this.#write(labels.state, row, words.loading, 'loading', time, 2);
      this.#turn(labels.state - 2, row, time, { kind: 'lamp', tone: 'loading', low: false });
      this.#beats.set(part, time + BEAT);
    }
  }

  /**
   * Writes a word, one flap after the other. Each leafs through a few letters before it finds
   * its own; `length` empties what an older, longer word left behind.
   */
  #write(
    column: number,
    row: number,
    word: string,
    tone: Tone,
    time: number,
    leaves: number,
    length = 0,
  ): void {
    [...word.padEnd(length)].forEach((letter, index) => {
      const flap = this.#flap(column + index, row);
      if (!flap || (letter === ' ' && flap.turns.length === 0)) return;
      const from = time + index * FLAP_GAP;
      for (let leaf = 0; leaf < leaves; leaf += 1) {
        const other = ALPHABET[(flap.column * 7 + row * 3 + leaf * 5) % ALPHABET.length] ?? 'A';
        this.#turn(
          flap.column,
          row,
          from + leaf * LEAF,
          { kind: 'letter', letter: other, tone },
          LEAF,
        );
      }
      const to: Face = letter === ' ' ? BLANK : { kind: 'letter', letter, tone };
      this.#turn(flap.column, row, from + leaves * LEAF, to);
    });
  }

  /** A flap turns at that time. What it was to do later no longer counts. */
  #turn(column: number, row: number, time: number, to: Face, length = TURN): void {
    const flap = this.#flap(column, row);
    if (!flap) return;
    flap.turns = flap.turns.filter((turn) => turn.time < time);
    flap.turns.push({ time, length, to });
  }

  #flap(column: number, row: number): Flap | undefined {
    if (column < 0 || column >= this.columns) return undefined;
    return this.flaps[row * this.columns + column];
  }
}
