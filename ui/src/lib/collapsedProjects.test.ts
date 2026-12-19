import { describe, expect, it } from 'vitest';
import { CollapsedProjectsState } from './collapsedProjects.svelte';
import { keptIn } from './kept';

function storage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values: Record<string, string> = {};
  return {
    getItem: (name) => values[name] ?? null,
    setItem: (name, value) => {
      values[name] = value;
    },
  };
}

describe('CollapsedProjectsState', () => {
  it('collapses a project and opens it again', () => {
    const collapsed = new CollapsedProjectsState();

    collapsed.toggle('/work/tower');
    expect(collapsed.has('/work/tower')).toBe(true);
    expect(collapsed.has('/work/other')).toBe(false);

    collapsed.toggle('/work/tower');
    expect(collapsed.has('/work/tower')).toBe(false);
  });

  it('collapses all projects but the active one and opens them all again', () => {
    const collapsed = new CollapsedProjectsState();
    const paths = ['/work/tower', '/work/other', '/work/third'];
    collapsed.toggle('/work/third');
    expect(collapsed.anyOpen(paths, '/work/tower')).toBe(true);

    collapsed.collapseAll(paths, '/work/tower');

    expect(collapsed.has('/work/tower')).toBe(false);
    expect(collapsed.has('/work/other')).toBe(true);
    expect(collapsed.has('/work/third')).toBe(true);
    expect(collapsed.anyOpen(paths, '/work/tower')).toBe(false);

    collapsed.expandAll();
    expect(paths.some((path) => collapsed.has(path))).toBe(false);
  });

  it('knows after a restart which projects were collapsed', () => {
    const kept = keptIn(storage());
    new CollapsedProjectsState(kept).toggle('/work/tower');

    const afterRestart = new CollapsedProjectsState(kept);

    expect(afterRestart.has('/work/tower')).toBe(true);
  });

  it('collapses nothing if what was kept cannot be read', () => {
    const kept = keptIn(storage());
    kept.write('collapsed-projects', '{broken');

    const collapsed = new CollapsedProjectsState(kept);

    expect(collapsed.has('/work/tower')).toBe(false);
  });
});
