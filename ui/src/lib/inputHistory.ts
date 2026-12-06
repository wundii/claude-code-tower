// What the user wrote to a session before, for getting it back into the field: the list of
// earlier inputs, the search in it, and the walk through it with the arrow keys.

import type { Entry, Locale } from './bridge';

/** Something the user wrote to a session before. */
export interface HistoryEntry {
  text: string;
  /** When it was sent, in seconds since 1970 (UTC), or `null` if that is not known. */
  sentSeconds: number | null;
}

/**
 * What the user wrote to a session, the newest first. `queued` are the messages that still
 * wait for the end of the turn; they are newer than the conversation and have no time yet.
 * A text that was sent several times appears once, at its newest place and with that time.
 * Blank messages are left out.
 */
export function historyOf(entries: Entry[], queued: string[] = []): HistoryEntry[] {
  const sent = entries.flatMap((entry): HistoryEntry[] =>
    entry.kind === 'user' ? [{ text: entry.text, sentSeconds: entry.sentSeconds ?? null }] : [],
  );
  const waiting = queued.map((text): HistoryEntry => ({ text, sentSeconds: null }));
  const newestFirst = [...sent, ...waiting].reverse();

  const seen = new Set<string>();
  const history: HistoryEntry[] = [];
  for (const entry of newestFirst) {
    if (entry.text.trim() === '' || seen.has(entry.text)) continue;

    seen.add(entry.text);
    history.push(entry);
  }

  return history;
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE;
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;
/** Up to this age a time is told as "… ago", beyond it as date and time. */
const RELATIVE_UP_TO_SECONDS = 5 * SECONDS_PER_DAY;

/**
 * How long ago something was sent, in the words of the language: in minutes, hours or days
 * up to five days, as date and time beyond that.
 */
export function ago(sentSeconds: number, nowSeconds: number, locale: Locale): string {
  // A clock that runs behind the core's must not put the time into the future.
  const age = Math.max(0, nowSeconds - sentSeconds);

  if (age > RELATIVE_UP_TO_SECONDS) {
    const dateAndTime = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return dateAndTime.format(new Date(sentSeconds * 1000));
  }

  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  if (age < SECONDS_PER_HOUR) {
    return relative.format(-Math.floor(age / SECONDS_PER_MINUTE), 'minute');
  }
  if (age < SECONDS_PER_DAY) {
    return relative.format(-Math.floor(age / SECONDS_PER_HOUR), 'hour');
  }
  return relative.format(-Math.floor(age / SECONDS_PER_DAY), 'day');
}

/** A piece of an earlier input. `matched` pieces are what the search was for. */
export interface HistoryPart {
  text: string;
  matched: boolean;
}

/** An earlier input that fits the search, cut into the pieces that fit and the rest. */
export interface HistoryMatch extends HistoryEntry {
  parts: HistoryPart[];
}

/**
 * The inputs that contain every word of the query, in the order of `history`. Upper and
 * lower case make no difference. A blank query fits every input.
 */
export function searchHistory(history: HistoryEntry[], query: string): HistoryMatch[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '');

  return history
    .filter((entry) => words.every((word) => entry.text.toLowerCase().includes(word)))
    .map((entry) => ({ ...entry, parts: partsOf(entry.text, words) }));
}

function partsOf(text: string, words: string[]): HistoryPart[] {
  const lowered = text.toLowerCase();
  // A few letters change their length in lower case. Then the places found in the lowered
  // text are not the places in the text, and nothing is marked.
  if (lowered.length !== text.length) return [{ text, matched: false }];

  const matchedAt = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    let start = lowered.indexOf(word);
    while (start !== -1) {
      matchedAt.fill(true, start, start + word.length);
      start = lowered.indexOf(word, start + word.length);
    }
  }

  const parts: HistoryPart[] = [];
  let pieceStart = 0;
  for (let index = 1; index <= text.length; index++) {
    if (index < text.length && matchedAt[index] === matchedAt[pieceStart]) continue;

    parts.push({ text: text.slice(pieceStart, index), matched: matchedAt[pieceStart] === true });
    pieceStart = index;
  }

  return parts;
}

/** Where a walk through the earlier inputs stands. */
export interface HistoryWalk {
  /** The place in the history of the input that is shown. */
  index: number;
  /** What was in the field before the walk began. It comes back at the walk's end. */
  unsent: string;
}

/**
 * One step to the input before the shown one. `walk` is `null` if no walk is running; then
 * the walk begins at the newest input and remembers `draft`. Gives `walk` itself back if
 * there is nothing older.
 */
export function stepOlder(
  history: HistoryEntry[],
  walk: HistoryWalk | null,
  draft: string,
): HistoryWalk | null {
  if (walk === null) {
    return history.length === 0 ? null : { index: 0, unsent: draft };
  }

  if (walk.index + 1 >= history.length) return walk;

  return { ...walk, index: walk.index + 1 };
}

/** One step to the input after the shown one, or `null` once the walk is past the newest. */
export function stepNewer(walk: HistoryWalk): HistoryWalk | null {
  return walk.index === 0 ? null : { ...walk, index: walk.index - 1 };
}

/** What the field shows at this place of the walk; without a walk, the unsent text. */
export function textOfWalk(
  history: HistoryEntry[],
  walk: HistoryWalk | null,
  unsent: string,
): string {
  if (walk === null) return unsent;

  return history[walk.index]?.text ?? walk.unsent;
}

/** Whether a caret at `position` stands in the first line of the text. */
export function isOnFirstLine(text: string, position: number): boolean {
  return !text.slice(0, position).includes('\n');
}

/** Whether a caret at `position` stands in the last line of the text. */
export function isOnLastLine(text: string, position: number): boolean {
  return !text.slice(position).includes('\n');
}

/** The end of the first line of the text. */
export function endOfFirstLine(text: string): number {
  const lineBreak = text.indexOf('\n');

  return lineBreak === -1 ? text.length : lineBreak;
}
