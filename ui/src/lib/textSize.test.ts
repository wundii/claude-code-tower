import { describe, expect, it, vi } from 'vitest';
import type { Kept } from './kept';
import { TextSizeState } from './textSize.svelte';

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

describe('TextSizeState', () => {
  it('starts in the drawn size if nothing is kept', () => {
    const apply = vi.fn();

    const textSize = new TextSizeState(apply, keptWith());

    expect(textSize.size).toBe('default');
    expect(apply).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('starts in the kept step', () => {
    const apply = vi.fn();

    const textSize = new TextSizeState(apply, keptWith({ 'text-size': 'larger' }));

    expect(textSize.size).toBe('larger');
    expect(apply).toHaveBeenCalledExactlyOnceWith(1.3);
  });

  it('takes a kept step it does not know for the drawn size', () => {
    const apply = vi.fn();

    const textSize = new TextSizeState(apply, keptWith({ 'text-size': 'huge' }));

    expect(textSize.size).toBe('default');
    expect(apply).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('applies and keeps a chosen step', () => {
    const apply = vi.fn();
    const kept = keptWith();
    const textSize = new TextSizeState(apply, kept);

    textSize.choose('large');

    expect(textSize.size).toBe('large');
    expect(apply).toHaveBeenLastCalledWith(1.15);
    expect(kept.all['text-size']).toBe('large');
  });
});
