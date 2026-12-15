// A diff as Git writes it, taken apart into the rows the UI draws: a row per section and per
// line, each line with its number in the old and in the new state (spec 0019, G3). Git's
// header lines are left out. This is drawing only: what differs is Git's to say.

import { pairLines } from './lineChanges';

/** One row of a drawn diff. */
export type DiffRow =
  | { kind: 'section'; place: SectionPlace; context: string }
  | { kind: 'added'; newLine: number; text: string }
  | { kind: 'removed'; oldLine: number; text: string }
  | { kind: 'same'; oldLine: number; newLine: number; text: string };

/**
 * Where a section lies: the whole of a new or a removed file with its number of lines, or
 * the lines from `from` to `to` (both counted) in the new state, or in the old one if
 * nothing of the section is left.
 */
export type SectionPlace =
  | { kind: 'new'; count: number }
  | { kind: 'gone'; count: number }
  | { kind: 'lines'; from: number; to: number };

/** A diff in rows, with how many lines came and went. */
export interface DiffLines {
  rows: DiffRow[];
  added: number;
  removed: number;
}

const SECTION = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

/**
 * Takes the diff apart. `null` if it has no section the rows could come from (a binary
 * file, a mode change, something that is no diff): then its text is shown as it is.
 */
export function diffLines(diff: string): DiffLines | null {
  const rows: DiffRow[] = [];
  let added = 0;
  let removed = 0;
  let oldLine = 0;
  let newLine = 0;
  let inSection = false;

  for (const line of diff.split('\n')) {
    const section = SECTION.exec(line);
    if (section) {
      oldLine = Number(section[1]);
      newLine = Number(section[3]);
      // Git leaves out the number of lines when it is 1.
      const oldCount = Number(section[2] ?? 1);
      const newCount = Number(section[4] ?? 1);
      inSection = true;
      rows.push({
        kind: 'section',
        place: placeOf(oldLine, oldCount, newLine, newCount),
        context: section[5] ?? '',
      });
    } else if (!inSection || line.startsWith('\\')) {
      // Git's header, or its remark that a file does not end with a line break.
      continue;
    } else if (line.startsWith('diff --git ')) {
      // The next file of a diff over several files: its header follows.
      inSection = false;
    } else if (line.startsWith('+')) {
      rows.push({ kind: 'added', newLine: newLine++, text: line.slice(1) });
      added += 1;
    } else if (line.startsWith('-')) {
      rows.push({ kind: 'removed', oldLine: oldLine++, text: line.slice(1) });
      removed += 1;
    } else if (line.startsWith(' ')) {
      rows.push({ kind: 'same', oldLine: oldLine++, newLine: newLine++, text: line.slice(1) });
    }
  }

  return rows.length > 0 ? { rows, added, removed } : null;
}

/** The rows up to and with the `most`-th line; sections do not count. */
export function firstLines(rows: DiffRow[], most = Infinity): DiffRow[] {
  let count = 0;
  const end = rows.findIndex((row) => row.kind !== 'section' && ++count > most);

  return end < 0 ? rows : rows.slice(0, end);
}

/** A row of a diff with the old state on the left and the new one on the right. */
export type SplitRow =
  (DiffRow & { kind: 'section' }) | { kind: 'pair'; left: DiffRow | null; right: DiffRow | null };

/**
 * The rows side by side: a line that went stands next to the one that came in its place, and
 * what has no counterpart has nothing beside it. `index` is where a section stood in the rows.
 */
export function splitRows(rows: DiffRow[]): { row: SplitRow; index: number }[] {
  const result: { row: SplitRow; index: number }[] = [];
  let removed: DiffRow[] = [];
  let added: DiffRow[] = [];

  function pairUp(index: number) {
    const texts = (lines: DiffRow[]) =>
      lines.map((line) => (line.kind === 'section' ? '' : line.text));
    // Lines that belong together stand side by side; what lies between them fills up.
    const pairs =
      removed.length > 0 && added.length > 0 ? pairLines(texts(removed), texts(added)) : [];
    let [left, right] = [0, 0];
    const fillUp = (toLeft: number, toRight: number) => {
      while (left < toLeft || right < toRight) {
        const row: SplitRow = {
          kind: 'pair',
          left: left < toLeft ? removed[left++]! : null,
          right: right < toRight ? added[right++]! : null,
        };
        result.push({ row, index });
      }
    };
    for (const pair of pairs) {
      fillUp(pair.removed, pair.added);
      fillUp(pair.removed + 1, pair.added + 1);
    }
    fillUp(removed.length, added.length);
    removed = [];
    added = [];
  }

  rows.forEach((row, index) => {
    if (row.kind === 'removed') {
      // Lines that went after others came begin a change of their own.
      if (added.length > 0) pairUp(index);
      removed.push(row);
    } else if (row.kind === 'added') {
      added.push(row);
    } else {
      pairUp(index);
      result.push({
        row: row.kind === 'section' ? row : { kind: 'pair', left: row, right: row },
        index,
      });
    }
  });
  pairUp(rows.length);

  return result;
}

const LINE_HEIGHT = 20;
/** A section with the room around it; above the first one there is none. */
const SECTION_HEIGHT = 40;
const ROOM_ABOVE = 6;
const ROOM_BELOW = 8;

/** How high `DiffView` draws these rows, so their room can be kept before they are drawn. */
export function heightOf(rows: DiffRow[]): number {
  const sections = rows.filter((row) => row.kind === 'section').length;
  const lines = rows.length - sections;

  return lines * LINE_HEIGHT + sections * SECTION_HEIGHT - ROOM_ABOVE + ROOM_BELOW;
}

/** Where a section lies. A new or a removed file starts at 0 on the other side. */
function placeOf(
  oldStart: number,
  oldCount: number,
  newStart: number,
  newCount: number,
): SectionPlace {
  if (oldStart === 0 && oldCount === 0) return { kind: 'new', count: newCount };
  if (newStart === 0 && newCount === 0) return { kind: 'gone', count: oldCount };

  const [from, count] = newCount > 0 ? [newStart, newCount] : [oldStart, oldCount];
  return { kind: 'lines', from, to: from + Math.max(count, 1) - 1 };
}
