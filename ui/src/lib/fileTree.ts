// The files of a session as a tree from the project folder on: folders first, then files,
// each by name. A chain of folders that hold nothing else is one row (`crates/core/src`).

/** One row of the tree, top to bottom. */
export type TreeRow<File> =
  | { kind: 'folder'; path: string; name: string; depth: number }
  | { kind: 'file'; file: File; name: string; depth: number };

interface Folder<File> {
  folders: Map<string, Folder<File>>;
  files: { name: string; file: File }[];
}

function emptyFolder<File>(): Folder<File> {
  return { folders: new Map(), files: [] };
}

function byName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function rows<File>(folder: Folder<File>, path: string, depth: number): TreeRow<File>[] {
  const result: TreeRow<File>[] = [];

  for (const first of [...folder.folders.keys()].sort(byName)) {
    let name = first;
    let inner = folder.folders.get(first)!;
    // A folder with nothing but one folder in it shares its row with that one.
    while (inner.files.length === 0 && inner.folders.size === 1) {
      const [next, deeper] = [...inner.folders.entries()][0]!;
      name = `${name}/${next}`;
      inner = deeper;
    }

    const folderPath = `${path}${name}/`;
    result.push({ kind: 'folder', path: folderPath, name, depth });
    result.push(...rows(inner, folderPath, depth + 1));
  }
  for (const { name, file } of [...folder.files].sort((a, b) => byName(a.name, b.name))) {
    result.push({ kind: 'file', file, name, depth });
  }

  return result;
}

/**
 * The rows of the tree for files with the given shown paths. A path that starts at the
 * root of the disk (a file outside the project) hangs under a folder named `/`.
 */
export function fileTree<File>(files: File[], shownPath: (file: File) => string): TreeRow<File>[] {
  const root = emptyFolder<File>();

  for (const file of files) {
    const path = shownPath(file);
    const parts = path.split('/').filter(Boolean);
    const name = parts.pop() ?? path;
    const folders = path.startsWith('/') ? ['/', ...parts] : parts;

    let folder = root;
    for (const part of folders) {
      let next = folder.folders.get(part);
      if (!next) {
        next = emptyFolder<File>();
        folder.folders.set(part, next);
      }
      folder = next;
    }
    folder.files.push({ name, file });
  }

  return rows(root, '', 0);
}
