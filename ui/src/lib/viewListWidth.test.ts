import { describe, expect, it } from 'vitest';
import type { Kept } from './kept';
import { ViewListWidthState } from './viewListWidth.svelte';

function keptWith(start: Record<string, string> = {}): Kept & { all: Record<string, string> } {
  const all = { ...start };
  return {
    all,
    read: (name) => all[name] ?? null,
    write: (name, value) => {
      all[name] = value;
    },
  };
}

describe('ViewListWidthState', () => {
  it('starts with the kept width', () => {
    expect(new ViewListWidthState(keptWith({ 'view-list-width': '512' })).width).toBe(512);
  });

  it('starts with its own width if nothing usable is kept', () => {
    expect(new ViewListWidthState(keptWith()).width).toBe(380);
    expect(new ViewListWidthState(keptWith({ 'view-list-width': '12' })).width).toBe(380);
    expect(new ViewListWidthState(keptWith({ 'view-list-width': 'breit' })).width).toBe(380);
  });

  it('keeps the width the user set', () => {
    const kept = keptWith();
    const width = new ViewListWidthState(kept);

    width.resize(444);

    expect(width.width).toBe(444);
    expect(kept.all['view-list-width']).toBe('444');
  });

  it('stays within what the line allows', () => {
    const width = new ViewListWidthState();

    width.resize(20);
    expect(width.width).toBe(200);
    width.resize(5000);
    expect(width.width).toBe(900);
  });

  it('keeps the width of another list under its own name, from its own start', () => {
    const kept = keptWith({ 'view-list-width': '500' });
    const tree = new ViewListWidthState(kept, 'mr-tree-width', 300);
    expect(tree.width).toBe(300);

    tree.resize(320);

    expect(kept.all['mr-tree-width']).toBe('320');
    expect(kept.all['view-list-width']).toBe('500');
  });
});
