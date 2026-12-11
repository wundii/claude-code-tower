import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge } from './bridge';
import { UpdateState } from './update.svelte';

const available = {
  kind: 'available',
  version: '1.2.3',
  url: 'https://github.com/wundii/claude-code-tower/releases/tag/v1.2.3',
} as const;

function bridgeThatFinds(found: Awaited<ReturnType<Bridge['checkForUpdate']>>) {
  const checkForUpdate = vi.fn(async () => found);

  return { bridge: { ...createExampleBridge(), checkForUpdate } as Bridge, checkForUpdate };
}

describe('UpdateState', () => {
  it('announces a newer version once, however often it is asked', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds(available);
    const announce = vi.fn();
    const update = new UpdateState(bridge, announce);

    await update.check();
    await update.check();

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('1.2.3', available.url);
    expect(update.found).toEqual(available);
  });

  it('announces nothing when this Tower is the newest', async () => {
    const announce = vi.fn();
    const update = new UpdateState(bridgeThatFinds({ kind: 'current' }).bridge, announce);

    await update.check();

    expect(announce).not.toHaveBeenCalled();
    expect(update.found).toEqual({ kind: 'current' });
  });

  it('stays silent when the check finds nothing out or fails', async () => {
    const announce = vi.fn();
    const nothing = new UpdateState(bridgeThatFinds(null).bridge, announce);
    const failing = new UpdateState(
      { ...createExampleBridge(), checkForUpdate: () => Promise.reject(new Error('offline')) },
      announce,
    );

    await nothing.check();
    await failing.check();

    expect(announce).not.toHaveBeenCalled();
    expect(nothing.found).toBeNull();
    expect(failing.found).toBeNull();
  });
});
