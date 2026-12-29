// Where in a file a section of a diff lies, so that the file can be shown right there. The
// diff may be older than the file: the lines are then looked for where they are now.
import { diffLines, type DiffRow } from './diffLines';

/** The lines of a section in the new state, the first of them counted from 1. Without lines it
 *  is the line of that number, whatever stands there. */
export interface LinePlace {
  from: number;
  lines: string[];
  /** The other places of the same change: they are marked as well, the view begins here. */
  others?: LinePlace[];
  /** Which of the lines are new or changed; the rest only stands around them. Without it all
   *  of them are. */
  edits?: Edits;
}

/** The changed lines of a place, by their position in it, counted from 0. */
export interface Edits {
  runs: { at: number; count: number }[];
  /** Where the change begins, also if lines only went away there. */
  first: number;
}

/**
 * The place of the section at this row, or of the first one. `null` if the file is wholly
 * new or nothing of the section is left in it.
 */
export function placeOfSection(rows: DiffRow[], at = 0): LinePlace | null {
  const section = rows[at];
  if (section?.kind !== 'section' || section.place.kind !== 'lines') return null;

  const rest = rows.slice(at + 1);
  const end = rest.findIndex((row) => row.kind === 'section');
  const within = end < 0 ? rest : rest.slice(0, end);
  const left = within.flatMap((row) => (row.kind === 'added' || row.kind === 'same' ? [row] : []));
  if (!left[0]) return null;

  return { from: left[0].newLine, lines: left.map((row) => row.text), edits: editsOf(within) };
}

function editsOf(rows: DiffRow[]): Edits {
  const runs: Edits['runs'] = [];
  let first: number | null = null;
  let at = 0;
  for (const { kind } of rows) {
    if (kind === 'added' || kind === 'removed') first ??= at;
    if (kind === 'added') {
      const last = runs.at(-1);
      if (last && last.at + last.count === at) last.count += 1;
      else runs.push({ at, count: 1 });
    }
    if (kind === 'added' || kind === 'same') at += 1;
  }
  return { runs, first: first ?? 0 };
}

/**
 * The place of the first section that is left in the file, with the places of all the other
 * sections: a change may touch lines that lie far apart. `null` as for one section.
 */
export function placeOfChange(rows: DiffRow[]): LinePlace | null {
  const places = rows.flatMap((row, at) => {
    const place = row.kind === 'section' ? placeOfSection(rows, at) : null;
    return place ? [place] : [];
  });
  const [first, ...others] = places;
  if (!first) return null;

  return others.length > 0 ? { ...first, others } : first;
}

/** The place of the change a diff shows, if there is one. */
export function placeOfDiff(diff: { diff: string } | null | undefined): LinePlace | null {
  const shown = diff ? diffLines(diff.diff) : null;

  return shown ? placeOfChange(shown.rows) : null;
}

/** One place of a change together with all the others of it. */
export function amongChange(rows: DiffRow[], place: LinePlace): LinePlace {
  const whole = placeOfChange(rows);
  const others = whole ? [whole, ...(whole.others ?? [])] : [];

  return {
    from: place.from,
    lines: place.lines,
    edits: place.edits,
    others: others
      .filter((other) => other.from !== place.from)
      .map(({ from, lines, edits }) => ({ from, lines, edits })),
  };
}

/** Whether the lines of the place stand in the text, wherever that is now. */
export function hasPlace(text: string, place: LinePlace): boolean {
  const { from } = findPlace(text, place);
  const lines = text.split('\n');

  return place.lines.every((line, offset) => lines[from - 1 + offset] === line);
}

/**
 * The first and the last line of the place in the text as it is now. Lines that moved are
 * found where they stand closest to their old place; lines that changed since are assumed
 * there.
 */
export function findPlace(text: string, place: LinePlace): { from: number; to: number } {
  const lines = text.replace(/\n$/, '').split('\n');
  const count = place.lines.length;
  const starts = lines.flatMap((line, index) =>
    line === place.lines[0] &&
    place.lines.every((wanted, offset) => lines[index + offset] === wanted)
      ? [index + 1]
      : [],
  );

  const distance = (start: number) => Math.abs(start - place.from);
  const nearest = starts.reduce<number | null>(
    (best, start) => (best === null || distance(start) < distance(best) ? start : best),
    null,
  );
  const from = nearest ?? Math.min(place.from, lines.length);

  return { from, to: Math.min(from + Math.max(count, 1) - 1, lines.length) };
}

/**
 * The lines of the place that were changed, where they are in the text now. What was changed
 * again since is left out; a place that is only a number names no change.
 */
export function editedLines(text: string, place: LinePlace): { from: number; to: number }[] {
  const { lines, edits } = place;
  if (lines.length === 0) return [];

  const runs = edits?.runs ?? [{ at: 0, count: lines.length }];
  const { from } = findPlace(text, place);
  if (hasPlace(text, place)) {
    return runs.map(({ at, count }) => ({ from: from + at, to: from + at + count - 1 }));
  }
  // Something around them is another by now: each run is looked for on its own. One of blanks
  // and brackets alone could be anywhere.
  return runs.flatMap(({ at, count }) => {
    const run = { from: place.from + at, lines: lines.slice(at, at + count) };
    const tells = run.lines.some((line) => /[\p{L}\p{N}]/u.test(line));
    return tells && hasPlace(text, run) ? [findPlace(text, run)] : [];
  });
}
