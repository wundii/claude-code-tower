// A diff as Git writes it, taken apart into the rows the UI draws: a row per section and per
// line, each line with its number in the old and in the new state (spec 0019, G3). Git's
// header lines are left out. This is drawing only: what differs is Git's to say.

/** One row of a drawn diff. */
export type DiffRow =
  | { kind: 'section'; line: number; context: string }
  | { kind: 'added'; newLine: number; text: string }
  | { kind: 'removed'; oldLine: number; text: string }
  | { kind: 'same'; oldLine: number; newLine: number; text: string };

/** A diff in rows, with how many lines came and went. */
export interface DiffLines {
  rows: DiffRow[];
  added: number;
  removed: number;
}

const SECTION = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/;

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
      newLine = Number(section[2]);
      inSection = true;
      // A new or a removed file starts at 0 on one side; the other side names the place.
      rows.push({ kind: 'section', line: newLine || oldLine, context: section[3] ?? '' });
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
