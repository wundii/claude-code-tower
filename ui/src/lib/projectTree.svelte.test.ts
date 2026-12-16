import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { ProjectTreeState } from './projectTree.svelte';

async function shown(sessionId = 'beispiel-1') {
  const tree = new ProjectTreeState(createExampleBridge());
  tree.show(sessionId);
  await tree.load(false);

  return tree;
}

const names = (tree: ProjectTreeState) => tree.rows.map(({ entry }) => entry.name);

describe('ProjectTreeState', () => {
  it('starts with all folders closed', async () => {
    const tree = await shown();

    expect(tree.inRepository).toBe(true);
    expect(names(tree)).toContain('crates/tower-core/src');
    expect(tree.rows.every(({ depth }) => depth === 0)).toBe(true);
  });

  it('opens a folder with what lies in it, and closes it again', async () => {
    const tree = await shown();

    await tree.toggle('docs', false);
    expect(tree.rows.filter(({ depth }) => depth === 1).map(({ entry }) => entry.path)).toEqual([
      'docs/adr',
      'docs/befehle.md',
      'docs/preise-2026.txt',
    ]);

    await tree.toggle('docs', false);
    expect(names(tree)).not.toContain('befehle.md');
  });

  it('opens a row of several folders as one', async () => {
    const tree = await shown();

    await tree.toggle('crates/tower-core/src', false);

    expect(names(tree)).toContain('usage.rs');
    expect(tree.isOpen('crates')).toBe(true);
  });

  it('remembers for each session which folders are open', async () => {
    const tree = await shown();
    await tree.toggle('docs', false);

    tree.show('beispiel-2');
    await tree.load(false);
    expect(tree.isOpen('docs')).toBe(false);

    tree.show('beispiel-1');
    await tree.load(false);
    expect(names(tree)).toContain('befehle.md');
  });
});
