import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type Session } from './bridge';
import { FileConflictsState } from './fileConflicts.svelte';

async function sessionNamed(bridge: Bridge, id: string): Promise<Session> {
  const sessions = await bridge.listSessions();
  return sessions.find((candidate) => candidate.id === id)!;
}

describe('FileConflictsState', () => {
  it('knows which sessions write to the same files', async () => {
    const conflicts = new FileConflictsState(createExampleBridge());

    await conflicts.load();

    expect(conflicts.of('beispiel-1')?.others.map((other) => other.sessionId)).toEqual([
      'beispiel-2',
    ]);
    expect(conflicts.of('beispiel-3')).toBeNull();
  });

  it('asks again when a session is new', async () => {
    const bridge = createExampleBridge();
    const conflicts = new FileConflictsState(bridge);
    const load = vi.spyOn(bridge, 'loadFileConflicts');

    await conflicts.sessionChanged(await sessionNamed(bridge, 'beispiel-1'));

    expect(load).toHaveBeenCalledOnce();
  });

  it('asks again when a session stops working, and not while it works on', async () => {
    const bridge = createExampleBridge();
    const conflicts = new FileConflictsState(bridge);
    const working = await sessionNamed(bridge, 'beispiel-2');
    conflicts.remember([working]);
    const load = vi.spyOn(bridge, 'loadFileConflicts');

    await conflicts.sessionChanged({ ...working, queued: [] });
    expect(load).not.toHaveBeenCalled();
    await conflicts.sessionChanged({ ...working, state: 'yourTurn' });

    expect(load).toHaveBeenCalledOnce();
  });

  it('forgets the conflict of a session that was closed', async () => {
    const bridge = createExampleBridge();
    const conflicts = new FileConflictsState(bridge);
    await conflicts.load();
    await bridge.closeSession('beispiel-2', true);

    await conflicts.sessionClosed('beispiel-2');

    expect(conflicts.of('beispiel-2')).toBeNull();
  });
});
