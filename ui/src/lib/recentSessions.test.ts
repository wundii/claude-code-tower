import { describe, expect, it, vi } from 'vitest';
import type { RecentSession } from './bridge';
import { createExampleBridge } from './bridge';
import { RecentSessionsState } from './recentSessions.svelte';

const recent = (sessionId: string): RecentSession => ({
  sessionId,
  account: 'main',
  lastActiveSeconds: 1,
  lastPrompt: null,
});

describe('RecentSessionsState', () => {
  it('knows the account of a session once it has read', async () => {
    const state = new RecentSessionsState({
      ...createExampleBridge(),
      loadRecentSessions: async () => [recent('a')],
    });
    expect(state.accountOf('a')).toBeUndefined();

    await state.load();

    expect(state.accountOf('a')).toBe('main');
    expect(state.accountOf('b')).toBeUndefined();
  });

  it('keeps the newest answer, and the last one when reading fails', async () => {
    let slow: (list: RecentSession[]) => void = () => {};
    const loadRecentSessions = vi
      .fn<() => Promise<RecentSession[]>>()
      .mockReturnValueOnce(new Promise((resolve) => (slow = resolve)))
      .mockResolvedValueOnce([recent('new')])
      .mockRejectedValueOnce(new Error('gone'));
    const state = new RecentSessionsState({ ...createExampleBridge(), loadRecentSessions });

    const first = state.load();
    await state.load();
    slow([recent('old')]);
    await first;
    await state.load();

    expect(state.list.map(({ sessionId }) => sessionId)).toEqual(['new']);
  });
});
