import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { EXAMPLE_MEMORY_MEGABYTES } from './bridge/example';
import { MemoryState } from './memory.svelte';

afterEach(() => vi.useRealTimers());

describe('MemoryState', () => {
  it('reads how much memory Tower uses', async () => {
    const memory = new MemoryState(createExampleBridge());

    await memory.load();

    expect(memory.megabytes).toBe(EXAMPLE_MEMORY_MEGABYTES);
  });

  it('reads the number again from time to time until it is stopped', async () => {
    vi.useFakeTimers();
    const loadMemory = vi.fn(async () => 100);
    const bridge: Bridge = { ...createExampleBridge(), loadMemory };
    const memory = new MemoryState(bridge);

    const stop = memory.watch();
    await vi.advanceTimersByTimeAsync(10_000);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(loadMemory).toHaveBeenCalledTimes(3);
  });
});
