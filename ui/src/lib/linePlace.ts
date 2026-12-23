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
  /** The change may be long ago: lines that are gone since are not taken for changed ones. */
  old?: boolean;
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
  const left = (end < 0 ? rest : rest.slice(0, end)).flatMap((row) =>
    row.kind === 'added' || row.kind === 'same' ? [row] : [],
  );

  return left[0] ? { from: left[0].newLine, lines: left.map((row) => row.text) } : null;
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
    others: others
      .filter((other) => other.from !== place.from)
      .map(({ from, lines }) => ({ from, lines })),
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
