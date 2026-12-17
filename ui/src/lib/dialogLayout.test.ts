import { describe, expect, it } from 'vitest';
import { DialogSplit, DialogWidth } from './dialogLayout.svelte';
import type { Kept } from './kept';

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

describe('DialogWidth', () => {
  it('starts with the width of its step', () => {
    expect(new DialogWidth('a', 'm').within(2000)).toBe(560);
    expect(new DialogWidth('a', 'l').within(2000)).toBe(780);
    expect(new DialogWidth('a', 'xl').within(2000)).toBe(1040);
  });

  it('leaves a part of the window free', () => {
    expect(new DialogWidth('a', 'xl').within(900)).toBe(760);
  });

  it('keeps the width of each dialog, and not below the smallest', () => {
    const kept = keptWith();

    new DialogWidth('a', 'l', kept).resize(901.4);
    new DialogWidth('b', 'l', kept).resize(100);

    expect(new DialogWidth('a', 'l', kept).within(2000)).toBe(901);
    expect(new DialogWidth('b', 'l', kept).within(2000)).toBe(440);
  });

  it('goes back to its step, also after a restart', () => {
    const kept = keptWith({ 'dialog-width-a': '900' });
    const width = new DialogWidth('a', 'l', kept);

    width.reset();

    expect(width.within(2000)).toBe(780);
    expect(new DialogWidth('a', 'l', kept).within(2000)).toBe(780);
  });

  it('does not take what it cannot read', () => {
    const width = new DialogWidth('a', 'l', keptWith({ 'dialog-width-a': 'breit' }));

    expect(width.within(2000)).toBe(780);
  });
});

describe('DialogSplit', () => {
  it('leaves each part at least a fifth', () => {
    const split = new DialogSplit('a', 0.4);

    split.resize(0.05);
    expect(split.share).toBe(0.2);
    split.resize(0.95);
    expect(split.share).toBe(0.8);
  });

  it('keeps how the room is shared and goes back to the start', () => {
    const kept = keptWith();
    new DialogSplit('a', 0.4, kept).resize(0.6);
    const split = new DialogSplit('a', 0.4, kept);
    expect(split.share).toBe(0.6);

    split.reset();

    expect(split.share).toBe(0.4);
    expect(new DialogSplit('a', 0.4, kept).share).toBe(0.4);
  });
});
