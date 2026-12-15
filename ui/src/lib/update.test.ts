import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_UPDATE, type Bridge } from './bridge';
import { UpdateState } from './update.svelte';

function bridgeThatFinds(found: Awaited<ReturnType<Bridge['checkForUpdate']>>) {
  const checkForUpdate = vi.fn<Bridge['checkForUpdate']>(async () => found);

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

  it('asks again each time the user wants to know', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds({ kind: 'current' });
    const update = new UpdateState(bridge);
    await update.check();
    checkForUpdate.mockResolvedValue(EXAMPLE_UPDATE);

    const found = await update.ask();

    expect(checkForUpdate).toHaveBeenCalledTimes(2);
    expect(found).toEqual(EXAMPLE_UPDATE);
    expect(update.found).toEqual(EXAMPLE_UPDATE);
  });

  it('shows that it is checking only while the user waits for it', async () => {
    const update = new UpdateState(bridgeThatFinds({ kind: 'current' }).bridge);

    const atStart = update.check();
    const shownAtStart = update.asking;
    await atStart;
    const asked = update.ask();
    const shownWhenAsked = update.asking;
    await asked;

    expect([shownAtStart, shownWhenAsked, update.asking]).toEqual([false, true, false]);
  });

  it('takes the answer of a check that is already under way', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds({ kind: 'current' });
    const update = new UpdateState(bridge);

    const atStart = update.check();
    const found = await update.ask();
    await atStart;

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    expect(found).toEqual({ kind: 'current' });
  });

  it('keeps what it knew when asking again finds nothing out', async () => {
    const { bridge, checkForUpdate } = bridgeThatFinds({ kind: 'current' });
    const update = new UpdateState(bridge);
    await update.check();
    checkForUpdate.mockRejectedValue(new Error('offline'));

    const found = await update.ask();

    expect(found).toBeNull();
    expect(update.found).toEqual({ kind: 'current' });
  });
});
