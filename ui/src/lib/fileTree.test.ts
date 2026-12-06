import { describe, expect, it } from 'vitest';
import { fileTree } from './fileTree';

function shape(paths: string[]): string[] {
  return fileTree(paths, (path) => path).map(
    (row) => `${'  '.repeat(row.depth)}${row.name}${row.kind === 'folder' ? '/' : ''}`,
  );
}

describe('fileTree', () => {
  it('puts files under their folders, folders first, each by name', () => {
    expect(shape(['README.md', 'docs/b.md', 'docs/a.md', 'Makefile', 'src/main.rs'])).toEqual([
      'docs/',
      '  a.md',
      '  b.md',
      'src/',
      '  main.rs',
      'Makefile',
      'README.md',
    ]);
  });

  it('shows a chain of folders that hold nothing else as one row', () => {
    expect(shape(['crates/core/src/a.rs', 'crates/core/src/sub/b.rs'])).toEqual([
      'crates/core/src/',
      '  sub/',
      '    b.rs',
      '  a.rs',
    ]);
  });

  it('hangs a file outside the project under the root of the disk', () => {
    expect(shape(['/etc/hosts', 'a.md'])).toEqual(['//etc/', '  hosts', 'a.md']);
  });

  it('sorts numbers in names by their value', () => {
    expect(shape(['adr/0010.md', 'adr/0002.md'])).toEqual(['adr/', '  0002.md', '  0010.md']);
  });

  it('has no rows without files', () => {
    expect(shape([])).toEqual([]);
  });

  it('gives each file row its file', () => {
    const rows = fileTree([{ shown: 'a/b.md', id: 7 }], (file) => file.shown);

    expect(rows[1]).toEqual({
      kind: 'file',
      file: { shown: 'a/b.md', id: 7 },
      name: 'b.md',
      depth: 1,
    });
  });
});
