// How the user laid out the dialogs (spec 0030): how wide each one is, and how its room is
// shared between a list and what stands beside or below it. Things of the display: the UI
// keeps them itself.
import { getContext, setContext } from 'svelte';
import { KEEPS_NOTHING, type Kept } from './kept';

/** The widths a dialog starts with, by what it has to show. */
export const DIALOG_WIDTHS = { m: 560, l: 780, xl: 1040, xxl: 1280 } as const;
export type DialogStep = keyof typeof DIALOG_WIDTHS;

/** A dialog can be dragged down to this width. */
export const DIALOG_MIN = 440;
/** This much of the window stays free beside a dialog. */
export const DIALOG_FREE = 140;

const SHARE_MIN = 0.2;
const SHARE_MAX = 0.8;

const KEY = Symbol('dialog-layout');

/** Lets the dialogs below this component keep their layout in `kept`. */
export function provideDialogLayout(kept: Kept): void {
  setContext(KEY, kept);
}

/** Where the dialogs keep their layout. Without a place above this component, nowhere. */
export function keptDialogLayout(): Kept {
  return getContext<Kept | undefined>(KEY) ?? KEEPS_NOTHING;
}

/** A number the user can change and take back to what it was at the start. */
class KeptNumber {
  #chosen = $state<number | null>(null);
  readonly #name: string;
  readonly #start: number;
  readonly #kept: Kept;

  constructor(name: string, start: number, fits: (value: number) => boolean, kept: Kept) {
    this.#name = name;
    this.#start = start;
    this.#kept = kept;
    const value = Number(kept.read(name) ?? Number.NaN);
    if (fits(value)) this.#chosen = value;
  }

  get value(): number {
    return this.#chosen ?? this.#start;
  }

  set(value: number): void {
    this.#chosen = value;
    this.#kept.write(this.#name, `${value}`);
  }

  reset(): void {
    this.#chosen = null;
    // An empty text does not count as a number the user chose.
    this.#kept.write(this.#name, '');
  }
}

export class DialogWidth {
  readonly #width: KeptNumber;

  constructor(name: string, step: DialogStep, kept: Kept = KEEPS_NOTHING) {
    this.#width = new KeptNumber(
      `dialog-width-${name}`,
      DIALOG_WIDTHS[step],
      (width) => width >= DIALOG_MIN,
      kept,
    );
  }

  /** The width in a window of this width, which may have no room for the chosen one. */
  within(windowWidth: number): number {
    return Math.min(this.#width.value, windowWidth - DIALOG_FREE);
  }

  resize(width: number): void {
    this.#width.set(Math.max(DIALOG_MIN, Math.round(width)));
  }

  reset(): void {
    this.#width.reset();
  }
}

/** Which part of the room the first of two parts takes, from 0 to 1. */
export class DialogSplit {
  static readonly MIN = SHARE_MIN;
  static readonly MAX = SHARE_MAX;
  readonly #share: KeptNumber;

  constructor(name: string, start: number, kept: Kept = KEEPS_NOTHING) {
    this.#share = new KeptNumber(
      `dialog-split-${name}`,
      start,
      (share) => share >= SHARE_MIN && share <= SHARE_MAX,
      kept,
    );
  }

  get share(): number {
    return this.#share.value;
  }

  resize(share: number): void {
    this.#share.set(Math.max(SHARE_MIN, Math.min(SHARE_MAX, share)));
  }

  reset(): void {
    this.#share.reset();
  }
}
