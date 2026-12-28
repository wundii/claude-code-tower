import { describe, expect, it, vi } from 'vitest';
import { GameState } from './game.svelte';

describe('GameState', () => {
  it('writes one state after the other and leaves out those in between', async () => {
    const written: string[] = [];
    let done = () => {};
    const game = new GameState({
      loadGameState: async () => written.at(-1) ?? null,
      keepGameState: (state) => {
        written.push(state);
        return new Promise((resolve) => (done = resolve));
      },
    });

    game.keep('1');
    game.keep('2');
    game.keep('3');
    expect(written).toEqual(['1']);
    done();
    await vi.waitFor(() => expect(written).toEqual(['1', '3']));

    const loaded = game.load();
    done();
    expect(await loaded).toBe('3');
  });

  it('tells once each time it is open that nothing can be kept', async () => {
    const told = vi.fn();
    const game = new GameState(
      { loadGameState: async () => null, keepGameState: () => Promise.reject(new Error('full')) },
      told,
    );

    game.open();
    game.keep('1');
    await game.load();
    game.keep('2');
    await game.load();
    expect(told).toHaveBeenCalledTimes(1);

    game.open();
    game.keep('3');
    await game.load();
    expect(told).toHaveBeenCalledTimes(2);
  });
});
