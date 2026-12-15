// The key the user holds to dictate (spec 0022, A1 and A9). Which one it is, the UI keeps
// itself, like the size of the text: the core never sees a key.
import { KEEPS_NOTHING, type Kept } from './kept';
import type { Translate } from './i18n';

/** A key with the modifiers that are held with it. */
export interface Shortcut {
  /** The place of the key on the keyboard, whatever the layout puts there. */
  code: string;
  /** What the key is called. The blank has no name of its own here. */
  label: string;
  control: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

/** `plain`: the key alone writes something. `taken`: it does something else already. */
export type ShortcutRefusal = 'plain' | 'taken';

export const USUAL_SHORTCUT: Shortcut = {
  code: 'Space',
  label: '',
  control: true,
  alt: false,
  shift: false,
  meta: false,
};

/** The name the key is kept under. */
const KEPT_NAME = 'dictation-key';

const MODIFIERS = ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta'];

/** These send, close or move through the text, with any modifier. */
const TAKEN_CODES =
  /^(Enter|NumpadEnter|Tab|Escape|Backspace|Delete|Home|End|PageUp|PageDown|Arrow\w+)$/;

/** With Ctrl these edit the text, search, or stop the turn. */
const TAKEN_WITH_CONTROL = ['A', 'C', 'F', 'R', 'V', 'X', 'Y', 'Z'];

/** The keys that are down, or `null` as long as only modifiers are. */
export function shortcutOf(event: KeyboardEvent): Shortcut | null {
  if (MODIFIERS.includes(event.key)) return null;

  return {
    code: event.code,
    label: labelOf(event),
    control: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
  };
}

function labelOf({ code, key }: KeyboardEvent): string {
  if (code === 'Space') return '';
  // With Shift the digits write something else.
  if (/^Digit\d$/.test(code)) return code.slice(-1);
  if (key === 'Dead' || key === 'Unidentified') return code;

  return key.length === 1 ? key.toUpperCase() : key;
}

/** Why this cannot be the key to dictate with, or `null` if it can. */
export function refusalOf(shortcut: Shortcut): ShortcutRefusal | null {
  const { code, label, control, alt, meta } = shortcut;
  if (TAKEN_CODES.test(code)) return 'taken';
  if (control && TAKEN_WITH_CONTROL.includes(label)) return 'taken';
  // The quick answers
  if (alt && /^Digit\d$/.test(code)) return 'taken';

  const writesNothing = /^F\d+$/.test(code);
  return control || alt || meta || writesNothing ? null : 'plain';
}

/** Whether exactly these keys are down. */
export function isDown(shortcut: Shortcut, event: KeyboardEvent): boolean {
  return (
    event.code === shortcut.code &&
    event.ctrlKey === shortcut.control &&
    event.altKey === shortcut.alt &&
    event.shiftKey === shortcut.shift &&
    event.metaKey === shortcut.meta
  );
}

/** Whether the key that was let go belongs to the shortcut. */
export function isLetGo(shortcut: Shortcut, event: KeyboardEvent): boolean {
  return (
    event.code === shortcut.code ||
    (shortcut.control && event.key === 'Control') ||
    (shortcut.alt && event.key === 'Alt') ||
    (shortcut.shift && event.key === 'Shift') ||
    (shortcut.meta && event.key === 'Meta')
  );
}

/** The shortcut as the user reads it, e.g. "Strg+Leertaste". */
export function shortcutText(t: Translate, shortcut: Shortcut): string {
  return [
    shortcut.control && t('dictation.key.control'),
    shortcut.alt && t('dictation.key.alt'),
    shortcut.shift && t('dictation.key.shift'),
    shortcut.meta && t('dictation.key.meta'),
    shortcut.code === 'Space' ? t('dictation.key.space') : shortcut.label,
  ]
    .filter((part) => part !== false)
    .join('+');
}

function readShortcut(kept: Kept): Shortcut {
  try {
    const read = JSON.parse(kept.read(KEPT_NAME) ?? '') as Shortcut;
    const whole =
      typeof read.code === 'string' &&
      typeof read.label === 'string' &&
      [read.control, read.alt, read.shift, read.meta].every((held) => typeof held === 'boolean');

    return whole && refusalOf(read) === null ? read : USUAL_SHORTCUT;
  } catch {
    // What cannot be read counts as the usual one.
    return USUAL_SHORTCUT;
  }
}

export class DictationKeyState {
  #shortcut = $state.raw<Shortcut>(USUAL_SHORTCUT);
  readonly #kept: Kept;

  constructor(kept: Kept = KEEPS_NOTHING) {
    this.#kept = kept;
    this.#shortcut = readShortcut(kept);
  }

  get shortcut(): Shortcut {
    return this.#shortcut;
  }

  /** Whether it is the one Tower comes with. */
  get usual(): boolean {
    const { code, control, alt, shift, meta } = this.#shortcut;
    return code === USUAL_SHORTCUT.code && control && !alt && !shift && !meta;
  }

  /** Dictates with these keys from now on, unless they are no good for it. */
  choose(shortcut: Shortcut): ShortcutRefusal | null {
    const refusal = refusalOf(shortcut);
    if (refusal !== null) return refusal;

    this.#shortcut = shortcut;
    this.#kept.write(KEPT_NAME, JSON.stringify(shortcut));
    return null;
  }

  reset(): void {
    this.choose(USUAL_SHORTCUT);
  }
}
