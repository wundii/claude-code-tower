// Large texts pasted into the field to write in: the field shows a one-line placeholder for
// each, as Claude Code's own terminal does, and the message goes out with the whole text in
// the placeholder's place.

/** A pasted text with more lines than this is large. */
export const MOST_LINES = 10;
/** A pasted text with more characters than this is large. */
export const MOST_CHARACTERS = 1000;

/** A large text that was pasted, and what stands in the field for it. */
export interface PastedText {
  /** Counts the pasted texts of one message, from one. */
  number: number;
  /** The one line that stands in the field in place of the text. */
  placeholder: string;
  text: string;
  lines: number;
  characters: number;
}

/** Makes the placeholder of a pasted text from its number and its size. */
export type Describe = (number: number, lines: number, characters: number) => string;

/** The text as it was pasted, with the line ends of every system as one kind. */
export function normalized(text: string): string {
  return text.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
}

/**
 * The text without the line ends it closes with, and the blanks among them: a copied line
 * often brings one along, and it is of no use in a message. Blanks at the end of a text with
 * no line end there stay.
 */
export function withoutTrailingBreaks(text: string): string {
  return text.replace(/[^\S\r\n]*[\r\n]\s*$/, '');
}

/** A text without a line end has one line; a line end at the very end opens no new line. */
export function lineCount(text: string): number {
  if (text === '') return 0;

  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  return body.split('\n').length;
}

/** Counts what a reader sees as characters, not the units a string is stored in. */
export function characterCount(text: string): number {
  return [...text].length;
}

/** Too large to stand in the field as it is. */
export function isLarge(text: string): boolean {
  return lineCount(text) > MOST_LINES || characterCount(text) > MOST_CHARACTERS;
}

/** The pasted text with its placeholder; its number follows the highest one in use. */
export function pasted(text: string, others: PastedText[], describe: Describe): PastedText {
  const clean = normalized(text);
  const number = Math.max(0, ...others.map((other) => other.number)) + 1;
  const lines = lineCount(clean);
  const characters = characterCount(clean);

  return {
    number,
    placeholder: describe(number, lines, characters),
    text: clean,
    lines,
    characters,
  };
}

/** The pasted texts whose placeholder still stands in the draft. A deleted one is dropped. */
export function present(pastes: PastedText[], draft: string): PastedText[] {
  return pastes.filter((paste) => draft.includes(paste.placeholder));
}

/**
 * The draft with every placeholder replaced by its text. It is done in one pass, so a pasted
 * text that itself contains something like a placeholder stays as it is.
 */
export function expanded(draft: string, pastes: PastedText[]): string {
  let rest = draft;
  let result = '';

  while (rest !== '') {
    let first: PastedText | null = null;
    let at = -1;
    for (const paste of pastes) {
      const found = rest.indexOf(paste.placeholder);
      if (found >= 0 && (at < 0 || found < at)) {
        first = paste;
        at = found;
      }
    }
    if (first === null) break;

    result += rest.slice(0, at) + first.text;
    rest = rest.slice(at + first.placeholder.length);
  }

  return result + rest;
}

/** The draft without the placeholder of this pasted text. */
export function without(draft: string, paste: PastedText): string {
  return draft.replaceAll(paste.placeholder, '');
}
