import { describe, expect, it } from 'vitest';
import { BranchFavoritesState } from './branchFavorites.svelte';
import type { Kept } from './kept';

function memory(start?: string): Kept {
  let value = start ?? null;
  return { read: () => value, write: (_, written) => (value = written) };
}

describe('BranchFavoritesState', () => {
  it('keeps the favorites of each project across a restart', () => {
    const kept = memory();
    const favorites = new BranchFavoritesState(kept);

    favorites.toggle('/p', 'refs/heads/main');
    favorites.toggle('/p', 'refs/tags/v1');
    favorites.toggle('/q', 'refs/heads/dev');
    favorites.toggle('/p', 'refs/tags/v1');

    const again = new BranchFavoritesState(kept);
    expect(again.of('/p')).toEqual(['refs/heads/main']);
    expect(again.has('/q', 'refs/heads/dev')).toBe(true);
    expect(again.has('/p', 'refs/heads/dev')).toBe(false);
  });

  it('starts without favorites if what was kept cannot be read', () => {
    expect(new BranchFavoritesState(memory('kaputt')).of('/p')).toEqual([]);
    expect(new BranchFavoritesState(memory('{"/p": "main"}')).of('/p')).toEqual([]);
  });
});
