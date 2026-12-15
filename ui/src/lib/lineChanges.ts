// What changed within a line of a diff: Git only says that a line went and another one came.
// Lines that are much alike are put together, and the words that differ between them are
// found, so that they can stand out. This is drawing only, like the rows of the diff.

import type { DiffRow } from './diffLines';

/** A part of a line, from one character up to before another. */
export interface LinePart {
  from: number;
  to: number;
}

/** So much of two lines has to be the same before they count as one changed line. */
const ALIKE = 0.5;
/** Beyond so many comparisons of words a block is taken line by line instead of searched. */
const MOST_IN_BLOCK = 2_000_000;
/** Beyond so many comparisons of words the whole middle of a line counts as changed. */
const MOST_WORDS = 40_000;

interface Compared {
  /** How much is the same, from 0 to 1. Blanks do not count. */
  alike: number;
  old: LinePart[];
  new: LinePart[];
}

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];
}

function weight(word: string): number {
  return /^\s/.test(word) ? 0 : word.length;
}

/** Which of the words are in both, in their order. */
function shared(a: string[], b: string[]): { a: boolean[]; b: boolean[] } {
  const inA = a.map(() => false);
  const inB = b.map(() => false);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    inA[start] = inB[start] = true;
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
    inA[endA] = inB[endB] = true;
  }

  const height = endA - start;
  const width = endB - start;
  if (height === 0 || width === 0 || height * width > MOST_WORDS) return { a: inA, b: inB };

  // The longest run of words both have, by what it weighs.
  const best = Array.from({ length: height + 1 }, () => new Array<number>(width + 1).fill(0));
  for (let i = height - 1; i >= 0; i -= 1) {
    for (let j = width - 1; j >= 0; j -= 1) {
      const same = a[start + i] === b[start + j];
      best[i]![j] = same
        ? best[i + 1]![j + 1]! + weight(a[start + i]!) + 0.1
        : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  while (i < height && j < width) {
    if (a[start + i] === b[start + j]) {
      inA[start + i] = inB[start + j] = true;
      i += 1;
      j += 1;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i += 1;
    else j += 1;
  }

  return { a: inA, b: inB };
}

/** The words that are not shared, as parts of the line. Only blanks between two join them. */
function partsOf(all: string[], same: boolean[]): LinePart[] {
  const parts: LinePart[] = [];
  let at = 0;
  let blanksSince = false;
  all.forEach((word, index) => {
    const from = at;
    at += word.length;
    if (same[index]) {
      blanksSince = blanksSince && weight(word) === 0;
      return;
    }
    const last = parts.at(-1);
    if (last && (last.to === from || blanksSince)) last.to = at;
    else parts.push({ from, to: at });
    blanksSince = true;
  });

  return parts;
}

function compare(old: string, next: string): Compared {
  const [a, b] = [words(old), words(next)];
  const same = shared(a, b);
  const total = [...a, ...b].reduce((sum, word) => sum + weight(word), 0);
  const common = a.reduce((sum, word, index) => sum + (same.a[index] ? weight(word) : 0), 0);

  return {
    alike: total === 0 ? 0 : (2 * common) / total,
    old: partsOf(a, same.a),
    new: partsOf(b, same.b),
  };
}

/** A line that went and the one that came in its place, by their positions. */
export interface LinePair {
  removed: number;
  added: number;
  changes: Compared;
}

/** The lines of a block that belong together, in their order. */
export function pairLines(removed: string[], added: string[]): LinePair[] {
  const pairs: LinePair[] = [];
  const size = (lines: string[]) => lines.reduce((sum, line) => sum + words(line).length, 0);
  if (size(removed) * size(added) > MOST_IN_BLOCK) {
    for (let at = 0; at < Math.min(removed.length, added.length); at += 1) {
      const changes = compare(removed[at]!, added[at]!);
      if (changes.alike >= ALIKE) pairs.push({ removed: at, added: at, changes });
    }
    return pairs;
  }

  const all = removed.map((old) => added.map((next) => compare(old, next)));
  const gain = (i: number, j: number) => {
    const { alike } = all[i]![j]!;
    return alike >= ALIKE ? alike : 0;
  };
  const best = Array.from({ length: removed.length + 1 }, () =>
    new Array<number>(added.length + 1).fill(0),
  );
  for (let i = removed.length - 1; i >= 0; i -= 1) {
    for (let j = added.length - 1; j >= 0; j -= 1) {
      const together = gain(i, j) > 0 ? best[i + 1]![j + 1]! + gain(i, j) : 0;
      best[i]![j] = Math.max(together, best[i + 1]![j]!, best[i]![j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  while (i < removed.length && j < added.length) {
    if (gain(i, j) > 0 && best[i]![j] === best[i + 1]![j + 1]! + gain(i, j)) {
      pairs.push({ removed: i, added: j, changes: all[i]![j]! });
      i += 1;
      j += 1;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i += 1;
    else j += 1;
  }

  return pairs;
}

type Line = Exclude<DiffRow, { kind: 'section' }>;

/** The parts of the changed lines that differ from the line they took the place of. */
export function changedParts(rows: DiffRow[]): Map<DiffRow, LinePart[]> {
  const parts = new Map<DiffRow, LinePart[]>();
  let removed: Line[] = [];
  let added: Line[] = [];

  function finish() {
    const texts = (lines: Line[]) => lines.map((line) => line.text);
    if (removed.length > 0 && added.length > 0) {
      for (const pair of pairLines(texts(removed), texts(added))) {
        parts.set(removed[pair.removed]!, pair.changes.old);
        parts.set(added[pair.added]!, pair.changes.new);
      }
    }
    removed = [];
    added = [];
  }

  for (const row of rows) {
    if (row.kind === 'removed') {
      if (added.length > 0) finish();
      removed.push(row);
    } else if (row.kind === 'added') added.push(row);
    else finish();
  }
  finish();

  return parts;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (character) => ESCAPES[character]!);
}

/**
 * Puts a `<mark>` around parts of a line that is HTML already. The positions count the
 * characters that are seen. A mark never reaches over the edge of another element.
 */
export function markParts(html: string, parts: LinePart[]): string {
  let result = '';
  let at = 0;
  let next = 0;
  let open = false;

  const close = () => {
    if (open) result += '</mark>';
    open = false;
  };
  for (const [piece] of html.matchAll(/<[^>]*>|&[^;\s]+;|[^<&]|[<&]/g)) {
    if (piece.length > 1 && piece.startsWith('<')) {
      close();
      result += piece;
      continue;
    }
    while (next < parts.length && at >= parts[next]!.to) {
      close();
      next += 1;
    }
    const part = parts[next];
    if (part && at >= part.from && !open) {
      result += '<mark>';
      open = true;
    }
    result += piece;
    at += 1;
  }
  close();

  return result;
}
