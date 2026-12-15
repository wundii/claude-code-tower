import { describe, expect, it } from 'vitest';
import type { GitRef } from './bridge';
import { branchRows, CLOSED_AT_FIRST, type BranchRow } from './gitBranches';

function ref(kind: GitRef['kind'], name: string, remote: string | null = null): GitRef {
  const id = `${kind}/${remote ?? ''}/${name}`;
  return {
    id,
    kind,
    name,
    remote,
    commit: 'a',
    current: false,
    upstream: null,
    ahead: 0,
    behind: 0,
  };
}

const REFS = [
  ref('local', 'main'),
  ref('local', 'feature/usage'),
  ref('local', 'feature/search'),
  ref('remote', 'main', 'origin'),
  ref('remote', 'main', 'fork'),
  ref('tag', 'v1'),
];

function drawn(rows: BranchRow[]): string[] {
  return rows.map(
    (row) => `${' '.repeat(row.depth)}${row.kind === 'group' ? row.group : row.name}`,
  );
}

describe('branchRows', () => {
  it('puts branches into folders and those of remotes below them, tags closed', () => {
    expect(drawn(branchRows(REFS, new Set(CLOSED_AT_FIRST)))).toEqual([
      'local',
      ' feature',
      '  search',
      '  usage',
      ' main',
      'remote',
      ' fork',
      '  main',
      ' origin',
      '  main',
      'tag',
    ]);
  });

  it('gives a folder with a single branch no row of its own', () => {
    const refs = [
      ref('local', 'fix/a/scroll'),
      ref('local', 'feature/x'),
      ref('local', 'feature/y'),
    ];

    expect(drawn(branchRows(refs, new Set()))).toEqual([
      'local',
      ' feature',
      '  x',
      '  y',
      ' fix/a/scroll',
    ]);
  });

  it('leaves out what lies in a closed folder', () => {
    const rows = branchRows(REFS.slice(0, 3), new Set(['local/feature/']));

    expect(drawn(rows)).toEqual(['local', ' feature', ' main']);
  });

  it('shows all a search finds, in closed groups, too', () => {
    expect(drawn(branchRows(REFS, new Set(['tag', 'local']), ' V1'))).toEqual(['tag', ' v1']);
    expect(drawn(branchRows(REFS, new Set(), 'origin/'))).toEqual(['remote', ' origin', '  main']);
  });
});
