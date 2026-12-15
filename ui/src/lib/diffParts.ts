// A diff as text, over one file or several, in the parts the UI draws: the files with their
// lines. Git writes such a diff for a stash. Claude writes one into an answer, often without
// the places of its sections; of that no line may get lost, whatever it looks like.

import type { DiffLines, DiffRow } from './diffLines';
import { diffLines } from './diffLines';

export type PartChange = 'created' | 'edited' | 'deleted' | 'renamed';

/** What a diff says about one file. */
export interface DiffPart {
  /** `null` if the diff does not name it. */
  path: string | null;
  /** The path before, if the file was renamed. */
  before: string | null;
  change: PartChange;
  /** The language of the file, as far as its name says it. */
  language: string;
  lines: DiffLines;
  /** The diff says where its lines lie. Without that they have no numbers. */
  numbered: boolean;
}

const FILE = 'diff --git ';
const SECTION = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;
/** What Git says about a file before its first section, apart from its names. */
const HEADER =
  /^(diff --git |index [\da-f]+\.\.|(new|deleted) file mode |(old|new) mode |(dis)?similarity index |(rename|copy) (from|to) )/;

/** Whether the names of a file stand here: a line for the old and one for the new state. */
function namesAt(lines: string[], at: number): boolean {
  return (lines[at]?.startsWith('--- ') && lines[at + 1]?.startsWith('+++ ')) ?? false;
}

/** The name as Git writes it: without `a/` or `b/`, and letters like `\303\274` put back. */
function nameOf(written: string): string | null {
  let name = written.trim().replace(/\t.*$/, '');
  if (name.startsWith('"') && name.endsWith('"')) {
    const bytes: number[] = [];
    const encoder = new TextEncoder();
    for (const [piece] of name.slice(1, -1).matchAll(/\\[0-7]{3}|\\.|[^\\]+/g)) {
      if (/^\\[0-7]{3}$/.test(piece)) bytes.push(parseInt(piece.slice(1), 8));
      else bytes.push(...encoder.encode(piece.replace(/^\\/, '')));
    }
    name = new TextDecoder().decode(new Uint8Array(bytes));
  }

  return name === '/dev/null' || name === '' ? null : name.replace(/^[ab]\//, '');
}

/** The ending of a file, or its name if it has none: both are names of languages. */
function languageOf(path: string | null): string {
  const name = path?.split('/').pop()?.toLowerCase() ?? '';

  return name.split('.').pop() ?? '';
}

function readPart(source: string[]): DiffPart {
  const said = (start: string) =>
    source.find((line) => line.startsWith(start))?.slice(start.length) ?? null;
  const firstSection = source.findIndex((line) => SECTION.test(line));
  const names = source.findIndex((_, at) => namesAt(source, at));
  // Within a section two lines can look like names: one that went and one that came.
  const named = names >= 0 && (firstSection < 0 || names < firstSection);
  const before = named ? nameOf(source[names]!.slice(4)) : null;
  const after = named ? nameOf(source[names + 1]!.slice(4)) : null;
  const renamed = said('rename to ');
  // Without changed lines only Git's first line names the file, twice and alike.
  const twice = said(FILE);
  const alone = twice === null ? null : nameOf(twice.slice(Math.ceil(twice.length / 2)));
  const path = after ?? before ?? (renamed === null ? alone : nameOf(renamed));

  const rows: DiffRow[] = [];
  let [added, removed, oldLine, newLine] = [0, 0, 1, 1];
  source.forEach((line, at) => {
    if (named && (at === names || at === names + 1)) return;
    if ((firstSection < 0 || at < firstSection) && HEADER.test(line)) return;
    if (line.startsWith('\\ ')) return;

    if (SECTION.test(line)) {
      // One section alone, for its place and the numbers its lines begin with.
      rows.push(...(diffLines(line)?.rows ?? []));
      [, oldLine = 1, newLine = 1] = (/^@@ -(\d+)\S* \+(\d+)/.exec(line) ?? []).map(Number);
    } else if (line.startsWith('+')) {
      rows.push({ kind: 'added', newLine: newLine++, text: line.slice(1) });
      added += 1;
    } else if (line.startsWith('-')) {
      rows.push({ kind: 'removed', oldLine: oldLine++, text: line.slice(1) });
      removed += 1;
    } else {
      const text = line.startsWith(' ') ? line.slice(1) : line;
      rows.push({ kind: 'same', oldLine: oldLine++, newLine: newLine++, text });
    }
  });

  let change: PartChange = 'edited';
  if (said('rename from ') !== null) change = 'renamed';
  else if (said('new file mode ') !== null || (named && before === null)) change = 'created';
  else if (said('deleted file mode ') !== null || (named && after === null)) change = 'deleted';

  return {
    path,
    before: change === 'renamed' ? nameOf(said('rename from ') ?? '') : null,
    change,
    language: languageOf(path),
    lines: { rows, added, removed },
    numbered: rows[0]?.kind === 'section',
  };
}

/** The files of a diff in their order. One that names none is a single part without a name. */
export function diffParts(diff: string): DiffPart[] {
  const lines = diff.replace(/\s+$/, '').split('\n');
  const byGit = lines.some((line) => line.startsWith(FILE));
  const begins = (at: number) =>
    byGit
      ? lines[at]!.startsWith(FILE)
      : namesAt(lines, at) && (at === 0 || SECTION.test(lines[at + 2] ?? ''));

  const parts: string[][] = [[]];
  lines.forEach((line, at) => {
    if (begins(at) && parts.at(-1)!.length > 0) parts.push([]);
    parts.at(-1)!.push(line);
  });

  return parts.map(readPart);
}
