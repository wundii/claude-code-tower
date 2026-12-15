import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bridge, GitLogCommit, GitRef, GitRefs, Session } from './bridge';
import { createExampleBridge } from './bridge';
import { GitLogState, NO_FILTERS, toCoreFilter } from './gitLog.svelte';
import { marksOf } from './gitMarks';

const PROJECT = { path: '/p', name: 'p' };

function commit(index: number): GitLogCommit {
  return {
    id: `c${index}`,
    parents: [`c${index + 1}`],
    author: 'Ada',
    email: 'ada@x.org',
    atSeconds: 1000 - index,
    subject: `Commit ${index}`,
    graph: null,
  };
}

function refs(changes: Partial<GitRefs> = {}): GitRefs {
  return {
    root: '/p',
    head: 'c0',
    refs: [],
    unpushed: [],
    remoteOnly: [],
    remotes: [],
    fetchedSeconds: null,
    ...changes,
  };
}

/** A bridge whose history has so many commits. */
function bridgeWith(count: number) {
  const all = Array.from({ length: count }, (_, index) => commit(index));
  const bridge: Bridge = {
    ...createExampleBridge(),
    gitRefs: vi.fn(async () => refs()),
    gitLogPage: vi.fn(async (_path, _filter, skip: number, size: number) => ({
      commits: all.slice(skip, skip + size),
      open: [{ commit: `after ${skip}`, colour: 0 }],
      more: all.length > skip + size,
    })),
    gitCommit: vi.fn(async (_path, id: string) => ({
      id,
      parents: [],
      author: { name: 'Ada', email: 'ada@x.org', atSeconds: 1 },
      committer: null,
      message: id,
      branches: [],
      files: [],
    })),
    gitRange: vi.fn(async () => []),
  };

  return bridge;
}

async function opened(count = 3) {
  const bridge = bridgeWith(count);
  const log = new GitLogState(bridge);
  await log.show(PROJECT);

  return { bridge, log };
}

describe('GitLogState', () => {
  it('opens with the checked out commit picked', async () => {
    const bridge = bridgeWith(5);
    vi.mocked(bridge.gitRefs).mockResolvedValue(refs({ head: 'c2' }));
    const log = new GitLogState(bridge);

    await log.show(PROJECT);

    expect(log.selected).toEqual(['c2']);
    expect(log.wanted).toEqual({ id: 'c2' });
    await vi.waitFor(() => expect(log.detail?.id).toBe('c2'));
  });

  it('opens without content if Git fails', async () => {
    const bridge = bridgeWith(5);
    vi.mocked(bridge.gitRefs).mockRejectedValue(new Error('no git'));
    const log = new GitLogState(bridge);

    await log.show(PROJECT);

    expect(log.project).toEqual(PROJECT);
    expect(log.refs).toBeNull();
    expect(log.commits).toEqual([]);
  });

  it('goes to the checked out commit, also if it lies far down', async () => {
    const bridge = bridgeWith(1200);
    vi.mocked(bridge.gitRefs).mockResolvedValue(refs({ head: 'c1100' }));
    const log = new GitLogState(bridge);

    await log.show(PROJECT);

    expect(log.selected).toEqual(['c1100']);
    await vi.waitFor(() => expect(log.commits).toHaveLength(1200));
    expect(log.wanted).toEqual({ id: 'c1100' });
    expect(log.loadingMore).toBe(false);
  });

  it('opens before its content if Git takes long', async () => {
    vi.useFakeTimers();
    const bridge = bridgeWith(3);
    let answer = () => {};
    vi.mocked(bridge.gitRefs).mockReturnValue(
      new Promise((resolve) => (answer = () => resolve(refs()))),
    );
    const log = new GitLogState(bridge);

    const opening = log.show(PROJECT);
    await vi.advanceTimersByTimeAsync(299);
    expect(log.project).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(log.project).toEqual(PROJECT);
    expect(log.opening).toBe(true);

    answer();
    await opening;
    vi.useRealTimers();
    expect(log.opening).toBe(false);
    expect(log.selected).toEqual(['c0']);
  });

  it('stays closed if it is closed while it opens', async () => {
    const log = new GitLogState(bridgeWith(5));

    const opening = log.show(PROJECT);
    log.close();
    await opening;

    expect(log.project).toBeNull();
  });

  it('loads page after page, each going on with the graph of the one before', async () => {
    const { bridge, log } = await opened(1200);

    await Promise.all([log.loadMore(), log.loadMore()]);

    expect(log.commits).toHaveLength(1000);
    expect(bridge.gitLogPage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(bridge.gitLogPage).mock.lastCall?.[4]).toEqual([
      { commit: 'after 0', colour: 0 },
    ]);

    await log.loadMore();
    await log.loadMore();
    expect(log.commits).toHaveLength(1200);
    expect(bridge.gitLogPage).toHaveBeenCalledTimes(3);
  });

  it('jumps to a commit far down', async () => {
    const { log } = await opened(1200);

    await log.jump('c1100');

    expect(log.selected).toEqual(['c1100']);
    expect(log.wanted).toEqual({ id: 'c1100' });
  });

  it('takes filters away that hide the commit it jumps to', async () => {
    const { bridge, log } = await opened(3);
    vi.mocked(bridge.gitLogPage).mockResolvedValueOnce({ commits: [], open: [], more: false });
    await log.narrow({ paths: ['a.txt'] });

    await log.jump('c1');

    expect(log.filters).toEqual(NO_FILTERS);
    expect(log.selected).toEqual(['c1']);
  });

  it('picks several commits and asks for what differs from the oldest to the newest', async () => {
    const { bridge, log } = await opened(6);

    log.pick('c3');
    log.pick('c1', 'extend');
    expect(log.selected).toEqual(['c1', 'c2', 'c3']);
    expect(bridge.gitRange).toHaveBeenLastCalledWith('/p', 'c3', 'c1');

    log.pick('c4', 'extend');
    expect(log.selected).toEqual(['c3', 'c4']);

    log.pick('c0', 'add');
    expect(log.selected).toEqual(['c3', 'c4', 'c0']);
    expect(bridge.gitRange).toHaveBeenLastCalledWith('/p', 'c4', 'c0');

    log.pick('c0', 'add');
    log.pick('c4', 'add');
    expect(log.selected).toEqual(['c3']);
  });

  it('drops the detail of a commit that is picked no longer', async () => {
    const { bridge, log } = await opened(3);
    let answer = (_: null) => {};
    vi.mocked(bridge.gitCommit).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    log.pick('c1');
    log.pick('c2');
    await vi.waitFor(() => expect(log.detail?.id).toBe('c2'));
    answer(null);
    await Promise.resolve();

    expect(log.detail?.id).toBe('c2');
  });

  it('keeps the filters of a project while Tower runs', async () => {
    const { bridge, log } = await opened(3);
    await log.narrow({ authors: ['ada@x.org'] });
    log.close();

    await log.show({ path: '/q', name: 'q' });
    expect(log.filters).toEqual(NO_FILTERS);

    await log.show(PROJECT);
    expect(log.filters.authors).toEqual(['ada@x.org']);
    expect(vi.mocked(bridge.gitLogPage).mock.lastCall?.[1].authors).toEqual(['ada@x.org']);
  });

  it('reads anew only if something moved, and keeps what is picked', async () => {
    const { bridge, log } = await opened(1200);
    await log.loadMore();
    log.pick('c700');

    await log.refresh();
    expect(bridge.gitLogPage).toHaveBeenCalledTimes(2);

    vi.mocked(bridge.gitRefs).mockResolvedValue(refs({ head: 'c1' }));
    await log.refresh();
    expect(bridge.gitLogPage).toHaveBeenCalledTimes(4);
    expect(log.commits).toHaveLength(1000);
    expect(log.selected).toEqual(['c700']);
  });

  it('looks again once a session of the project stops working', async () => {
    const { bridge, log } = await opened(3);
    const session = (state: Session['state'], projectPath = '/p') =>
      ({ id: projectPath, projectPath, state }) as Session;

    await log.sessionChanged(session('working'));
    await log.sessionChanged(session('working', '/q'));
    await log.sessionChanged(session('yourTurn', '/q'));
    expect(bridge.gitRefs).toHaveBeenCalledTimes(1);

    await log.sessionChanged(session('yourTurn'));
    expect(bridge.gitRefs).toHaveBeenCalledTimes(2);
  });

  describe('the search', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('starts once nothing was typed for a moment', async () => {
      const { bridge, log } = await opened(3);

      log.search('um');
      await vi.advanceTimersByTimeAsync(200);
      log.search('umla');
      await vi.advanceTimersByTimeAsync(299);
      expect(bridge.gitLogPage).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1);
      expect(bridge.gitLogPage).toHaveBeenCalledTimes(2);
      expect(vi.mocked(bridge.gitLogPage).mock.lastCall?.[1].text).toBe('umla');
    });
  });
});

describe('toCoreFilter', () => {
  it('turns days into seconds, both ends included', () => {
    const last = toCoreFilter({ ...NO_FILTERS, date: { kind: 'last', days: 7 } }, 1_000_000);
    expect(last).toMatchObject({ since: 1_000_000 - 7 * 86_400, until: null });

    const range = toCoreFilter(
      { ...NO_FILTERS, date: { kind: 'range', from: '2026-12-05', to: '2026-12-05' } },
      0,
    );
    expect(range.until! - range.since!).toBe(86_399);
    expect(new Date(range.since! * 1000).getDate()).toBe(5);

    const open = toCoreFilter(
      { ...NO_FILTERS, date: { kind: 'range', from: '', to: '2026-12-05' } },
      0,
    );
    expect(open.since).toBeNull();
  });
});

describe('marksOf', () => {
  it('gives a branch and its upstream on one commit one mark, the checked out one first', () => {
    const ref = (id: string, changes: Partial<GitRef>): GitRef => ({
      id,
      kind: 'local',
      name: id,
      remote: null,
      commit: 'a',
      current: false,
      upstream: null,
      ahead: 0,
      behind: 0,
      ...changes,
    });
    const marks = marksOf([
      ref('v1', { kind: 'tag' }),
      ref('fix', { upstream: 'origin-fix' }),
      ref('main', { current: true, upstream: 'origin-main' }),
      ref('origin-main', { kind: 'remote', name: 'main', remote: 'origin' }),
      ref('origin-fix', { kind: 'remote', name: 'fix', remote: 'origin', commit: 'b' }),
    ]);

    expect(marks.get('a')).toEqual([
      { text: 'main · origin/main', kind: 'head' },
      { text: 'fix', kind: 'local' },
      { text: 'v1', kind: 'tag' },
    ]);
    expect(marks.get('b')).toEqual([{ text: 'origin/fix', kind: 'remote' }]);
  });
});
