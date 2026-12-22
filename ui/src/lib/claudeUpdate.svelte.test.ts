import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_CLAUDE_UPDATE, type Bridge } from './bridge';
import { ClaudeUpdateState } from './claudeUpdate.svelte';

function bridgeWith(some: Partial<Bridge>): Bridge {
  return { ...createExampleBridge(), ...some } as Bridge;
}

describe('ClaudeUpdateState', () => {
  it('checks once and keeps what it found', async () => {
    const checkClaudeUpdate = vi.fn<Bridge['checkClaudeUpdate']>(async () => EXAMPLE_CLAUDE_UPDATE);
    const claude = new ClaudeUpdateState(bridgeWith({ checkClaudeUpdate }));

    await claude.check();
    await claude.check();

    expect(checkClaudeUpdate).toHaveBeenCalledTimes(1);
    expect(claude.found).toEqual(EXAMPLE_CLAUDE_UPDATE);
  });

  it('has nothing to report if the check fails', async () => {
    const claude = new ClaudeUpdateState(
      bridgeWith({ checkClaudeUpdate: () => Promise.reject(new Error('no claude')) }),
    );

    await claude.check();

    expect(claude.found).toBeNull();
  });

  it('runs one update at a time and keeps how it ended', async () => {
    let end: (outcome: Awaited<ReturnType<Bridge['updateClaudeCode']>>) => void = () => {};
    const updateClaudeCode = vi.fn<Bridge['updateClaudeCode']>(
      () => new Promise((resolve) => (end = resolve)),
    );
    const claude = new ClaudeUpdateState(bridgeWith({ updateClaudeCode }));

    const first = claude.update();
    const second = claude.update();
    expect(claude.running).toBe(true);
    end({ kind: 'updated', version: '2.1.360' });
    await Promise.all([first, second]);

    expect(updateClaudeCode).toHaveBeenCalledTimes(1);
    expect(claude.running).toBe(false);
    expect(claude.outcome).toEqual({ kind: 'updated', version: '2.1.360' });
  });

  it('counts an update that cannot be started as failed', async () => {
    const claude = new ClaudeUpdateState(
      bridgeWith({ updateClaudeCode: () => Promise.reject(new Error('no core')) }),
    );

    await claude.update();

    expect(claude.outcome).toEqual({ kind: 'failed', detail: null });
    expect(claude.running).toBe(false);
  });
});
