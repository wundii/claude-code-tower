// The branches and tags of a project as the rows of a tree (spec 0021, B1, B2 and B9): the
// favorites, local branches, those of each remote and tags, with a slash in a name as a folder.

import type { GitRef } from './bridge';
import { fileTree, type TreeRow } from './fileTree';
import { refName } from './gitMarks';

export type BranchRow =
  | { kind: 'group'; key: string; group: 'favorite' | 'local' | 'remote' | 'tag'; depth: number }
  | { kind: 'folder'; key: string; name: string; depth: number }
  | { kind: 'ref'; key: string; ref: GitRef; name: string; depth: number };

/** A folder with a single branch in it shares its row with that one: `fix/scroll`. */
function compact(rows: TreeRow<GitRef>[]): TreeRow<GitRef>[] {
  const result: TreeRow<GitRef>[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    const next = rows[index + 1];
    const after = rows[index + 2];
    const alone = after === undefined || after.depth <= row.depth;
    if (row.kind === 'folder' && next?.kind === 'file' && alone) {
      result.push({ ...next, name: `${row.name}/${next.name}`, depth: row.depth });
      index += 1;
    } else {
      result.push(row);
    }
  }

  return result;
}

/** What is closed when the tree comes up. */
export const CLOSED_AT_FIRST = ['tag'];

/**
 * The rows that are to be seen. `closed` are the keys of closed groups and folders. A search
 * shows all it finds, in closed ones, too. The favorites, given by their ids, stand on top
 * with their whole names, and in their place in the tree as well.
 */
export function branchRows(
  refs: GitRef[],
  closed: ReadonlySet<string>,
  search = '',
  favorites: string[] = [],
): BranchRow[] {
  const wanted = search.trim().toLowerCase();
  const isClosed = (key: string) => wanted === '' && closed.has(key);
  const found = refs.filter((ref) =>
    `${ref.remote ?? ''}/${ref.name}`.toLowerCase().includes(wanted),
  );
  const rows: BranchRow[] = [];

  function add(prefix: string, of: GitRef[], depth: number) {
    /** How deep the closed folder lies whose content is left out. */
    let hiddenBelow = Infinity;
    for (const row of compact(fileTree(of, (ref) => ref.name))) {
      if (row.depth > hiddenBelow) continue;

      hiddenBelow = Infinity;
      if (row.kind === 'file') {
        const { file: ref, name } = row;
        rows.push({ kind: 'ref', key: ref.id, ref, name, depth: depth + row.depth });
        continue;
      }
      const key = `${prefix}/${row.path}`;
      rows.push({ kind: 'folder', key, name: row.name, depth: depth + row.depth });
      if (isClosed(key)) hiddenBelow = row.depth;
    }
  }

  const marked = found.filter((ref) => favorites.includes(ref.id));
  if (marked.length > 0) {
    rows.push({ kind: 'group', key: 'favorite', group: 'favorite', depth: 0 });
    if (!isClosed('favorite')) {
      for (const ref of marked) {
        rows.push({ kind: 'ref', key: `favorite/${ref.id}`, ref, name: refName(ref), depth: 1 });
      }
    }
  }

  for (const group of ['local', 'remote', 'tag'] as const) {
    const members = found.filter((ref) => ref.kind === group);
    if (members.length === 0) continue;

    rows.push({ kind: 'group', key: group, group, depth: 0 });
    if (isClosed(group)) continue;
    if (group !== 'remote') {
      add(group, members, 1);
      continue;
    }
    for (const remote of [...new Set(members.map((ref) => ref.remote ?? ''))].sort()) {
      const key = `remote:${remote}`;
      rows.push({ kind: 'folder', key, name: remote, depth: 1 });
      if (!isClosed(key)) {
        add(
          key,
          members.filter((ref) => (ref.remote ?? '') === remote),
          2,
        );
      }
    }
  }

  return rows;
}
