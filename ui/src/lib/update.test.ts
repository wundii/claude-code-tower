import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_UPDATE, type Bridge } from './bridge';
import { UpdateState } from './update.svelte';

function bridgeThatFinds(found: Awaited<ReturnType<Bridge['checkForUpdate']>>) {
  const checkForUpdate = vi.fn(async () => found);

  return { bridge: { ...createExampleBridge(), checkForUpdate } as Bridge, checkForUpdate };
}

describe('UpdateState', () => {
  it('asks once and keeps a newer version', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds(EXAMPLE_UPDATE);
    const update = new UpdateState(bridge);

    await update.check();
    await update.check();

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(update.found).toEqual(EXAMPLE_UPDATE);
  });

  it('keeps that this version is the newest one', async () => {
    const update = new UpdateState(bridgeThatFinds({ kind: 'current' }).bridge);

    await update.check();

    expect(update.found).toEqual({ kind: 'current' });
  });

  it('knows nothing if the check finds nothing out or fails', async () => {
    const nothing = new UpdateState(bridgeThatFinds(null).bridge);
    const failing = new UpdateState({
      ...createExampleBridge(),
      checkForUpdate: () => Promise.reject(new Error('offline')),
    } as Bridge);

    await nothing.check();
    await failing.check();

    expect(nothing.found).toBeNull();
    expect(failing.found).toBeNull();
  });
});
