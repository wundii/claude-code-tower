import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import {
  createExampleBridge,
  type Fetched,
  type PushPreview,
  type RemoteProblem,
  type Session,
} from './bridge';
import GitPushDialog from './GitPushDialog.svelte';
import { GitRemoteState, problemText } from './gitRemote.svelte';
import { createTranslate } from './i18n';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

function setUp(atWork = false) {
  const bridge = createExampleBridge();
  const around = {
    t,
    toast: vi.fn(),
    isAtWork: () => atWork,
    onChanged: vi.fn(),
    openLink: vi.fn(),
  };

  return { bridge, around, remote: new GitRemoteState(bridge, around) };
}

describe('GitRemoteState', () => {
  it('says what came from where', async () => {
    const { bridge, around, remote } = setUp();

    await remote.fetch('/p');
    expect(around.toast).toHaveBeenLastCalledWith('success', 'Alles aktuell');

    bridge.gitFetch = async () => ({ commits: 3, remotes: ['origin', 'fork'] });
    await remote.fetch('/p');
    expect(around.toast).toHaveBeenLastCalledWith('success', 'Neue Commits von origin, fork: 3');
    expect(around.onChanged).toHaveBeenCalledWith('/p');
  });

  it('asks what to pull and push once a session has stopped working, not before', async () => {
    const { bridge, remote } = setUp();
    bridge.gitDistance = vi.fn(async () => ({ toPull: 0, toPush: 2 }));
    const session = { id: 's', projectPath: '/p' } as Session;

    await remote.sessionChanged({ ...session, state: 'working' });
    await remote.sessionChanged({ ...session, state: 'working' });
    expect(bridge.gitDistance).not.toHaveBeenCalled();

    await remote.sessionChanged({ ...session, state: 'yourTurn' });
    expect(bridge.gitDistance).toHaveBeenCalledTimes(1);
    expect(remote.distance['/p']).toEqual({ toPull: 0, toPush: 2 });
  });

  it('does one thing at a time per project', async () => {
    const { bridge, remote } = setUp();
    let done = () => {};
    bridge.gitFetch = vi.fn(
      () => new Promise<Fetched>((resolve) => (done = () => resolve({ commits: 0, remotes: [] }))),
    );

    const first = remote.fetch('/p');
    await remote.fetch('/p');
    await remote.pull('/p', 'main', true);
    expect(remote.running['/p']).toEqual({ kind: 'fetch' });
    expect(bridge.gitFetch).toHaveBeenCalledTimes(1);

    done();
    await first;
    expect(remote.running['/p']).toBeUndefined();
  });

  it('asks before it pulls files Claude works with, but not for another branch', async () => {
    const { bridge, remote } = setUp(true);
    bridge.gitPull = vi.fn(async () => ({ commits: 1 }));

    await remote.pull('/p', 'side', false);
    expect(bridge.gitPull).toHaveBeenCalledTimes(1);

    await remote.pull('/p', 'main', true);
    expect(remote.asking).toEqual({ kind: 'pull', projectPath: '/p', branch: 'main' });
    expect(bridge.gitPull).toHaveBeenCalledTimes(1);
    remote.cancelAsking();

    await remote.pull('/p', 'main', true);
    await remote.confirm();
    expect(bridge.gitPull).toHaveBeenLastCalledWith('/p', 'main');
  });

  it('checks out a branch of the remote as a local one, and asks while Claude works', async () => {
    const { bridge, around, remote } = setUp(true);
    const refs = (await bridge.gitRefs('/p'))!.refs;
    const search = refs.find((ref) => ref.id === 'refs/remotes/origin/fix/search')!;

    await remote.checkout('/p', search);
    expect(remote.asking).toEqual({ kind: 'checkout', projectPath: '/p', ref: search });
    await remote.confirm();

    expect(around.toast).toHaveBeenLastCalledWith(
      'success',
      'fix/search ist neu angelegt und ausgecheckt, folgt origin/fix/search',
    );
    const current = (await bridge.gitRefs('/p'))!.refs.find((ref) => ref.current);
    expect(current?.id).toBe('refs/heads/fix/search');
    expect(around.onChanged).toHaveBeenCalledWith('/p');
  });

  it('names the files a checkout would overwrite', async () => {
    const { bridge, around, remote } = setUp();
    const refs = (await bridge.gitRefs('/p'))!.refs;
    bridge.gitCheckout = () =>
      Promise.reject({ problem: { kind: 'inTheWay', files: ['a.txt'] }, output: 'error' });

    await remote.checkout(
      '/p',
      refs.find((ref) => ref.name === 'fix/scroll')!,
    );

    const [kind, text] = around.toast.mock.lastCall!;
    expect(kind).toBe('error');
    expect(text).toBe(
      'Das Auschecken würde deine Änderungen überschreiben. Es ist nichts passiert. Im Weg: a.txt',
    );
  });

  it('pushes only what was shown, and only once the user says so', async () => {
    const { bridge, around, remote } = setUp();
    bridge.gitPush = vi.fn(async () => ({ link: 'https://x.org/new' }));

    await remote.preparePush('/p', 'main');
    expect(remote.push?.preview.count).toBe(4);
    expect(bridge.gitPush).not.toHaveBeenCalled();
    const { commit } = remote.push!.preview;

    await remote.confirmPush();
    expect(bridge.gitPush).toHaveBeenCalledWith('/p', 'main', 'origin', commit);
    expect(remote.push).toBeNull();
    const [kind, , action] = around.toast.mock.lastCall!;
    expect(kind).toBe('success');
    action.run();
    expect(around.openLink).toHaveBeenCalledWith('https://x.org/new');
  });

  it('keeps what Git said for the details', async () => {
    const { bridge, around, remote } = setUp();
    bridge.gitPull = () => Promise.reject({ problem: { kind: 'failed' }, output: 'fatal: no' });

    await remote.pull('/p', 'main', true);

    const [kind, text, action] = around.toast.mock.lastCall!;
    expect([kind, text]).toEqual(['error', 'main ließ sich nicht pullen.']);
    action.run();
    expect(remote.output).toBe('fatal: no');
    expect(around.onChanged).toHaveBeenCalled();
  });
});

describe('problemText', () => {
  it('names what stands against it', () => {
    const text = (problem: RemoteProblem) =>
      problemText(t, { kind: 'pull', branch: 'main' }, { problem, output: '' });

    expect(text({ kind: 'diverged', upstream: 'origin/main' })).toContain(
      'main und origin/main sind auseinandergelaufen',
    );
    expect(text({ kind: 'inTheWay', files: ['a.txt', 'b.txt'] })).toContain('a.txt, b.txt');
    expect(text({ kind: 'otherWorktree', path: '/q' })).toContain('/q');
  });
});

describe('GitPushDialog', () => {
  const PREVIEW: PushPreview = {
    branch: 'neu',
    commit: 'a',
    remote: 'origin',
    remotes: ['origin', 'fork'],
    setsUpstream: true,
    behind: false,
    commits: [
      {
        id: 'a',
        parents: [],
        author: 'Ada',
        email: 'ada@x.org',
        atSeconds: 1,
        subject: 'Etwas Neues',
        graph: null,
      },
    ],
    count: 3,
  };

  function show(changes: Partial<PushPreview> = {}) {
    const on = {
      onRemote: vi.fn(),
      onPush: vi.fn(),
      onClose: vi.fn(),
      loadDiff: vi.fn(async () => null),
    };
    const loadCommit = vi.fn(async () => ({
      id: 'a',
      parents: [],
      author: { name: 'Ada', email: 'ada@x.org', atSeconds: 1 },
      committer: null,
      message: 'Etwas Neues',
      branches: [],
      files: [{ path: 'src/neu.ts', before: null, state: 'added' as const, added: 2, removed: 0 }],
    }));
    render(GitPushDialog, {
      props: { preview: { ...PREVIEW, ...changes }, loadCommit, locale: 'de', t, ...on },
    });

    return on;
  }

  it('shows where to, what goes out and the files of a commit', async () => {
    const on = show();

    expect(screen.getByText('origin/neu')).toBeTruthy();
    expect(screen.getByText('neu folgt danach origin/neu.')).toBeTruthy();
    expect(screen.getByText('Weitere Commits: 2')).toBeTruthy();
    // The newest commit is picked at once: its content stands at the right.
    const commit = await screen.findByRole('region', { name: 'Etwas Neues' });
    expect(await within(commit).findByText('neu.ts')).toBeTruthy();
    expect(within(commit).getAllByText('+2').length).toBeGreaterThan(0);

    // A click on a file shows how it differs.
    await fireEvent.click(within(commit).getByRole('button', { name: /neu\.ts/ }));
    await waitFor(() =>
      expect(on.loadDiff).toHaveBeenCalledWith(
        'a',
        expect.objectContaining({ path: 'src/neu.ts' }),
      ),
    );

    await fireEvent.click(screen.getByRole('button', { name: 'Remote: origin' }));
    await fireEvent.click(screen.getByRole('option', { name: 'fork' }));
    expect(on.onRemote).toHaveBeenCalledWith('fork');

    await fireEvent.click(screen.getByRole('button', { name: 'Pushen' }));
    expect(on.onPush).toHaveBeenCalledOnce();
  });

  it('shows a picked file in a part of its own that can be resized and closed', async () => {
    show();
    const commit = await screen.findByRole('region', { name: 'Etwas Neues' });
    const row = await within(commit).findByRole('button', { name: /neu\.ts/ });
    const file = () => screen.queryByRole('region', { name: 'src/neu.ts' });
    expect(file()).toBeNull();

    await fireEvent.click(row);
    expect(commit.contains(file())).toBe(false);
    expect(within(file()!).getByText('src/neu.ts')).toBeTruthy();

    const before = commit.style.flex;
    const line = screen.getByRole('button', { name: t('dialog.split') });
    await fireEvent.keyDown(line, { key: 'ArrowDown' });
    expect(commit.style.flex).not.toBe(before);

    await fireEvent.click(within(file()!).getByRole('button', { name: t('dialog.close') }));
    expect(file()).toBeNull();
    expect(screen.queryByRole('button', { name: t('dialog.split') })).toBeNull();
  });

  it('lets the commits be made wider with the line beside them', async () => {
    show();
    const line = screen.getByRole('button', { name: 'Breite der Details ändern' });
    const commits = document.querySelector<HTMLElement>('.commits')!;
    expect(commits.style.getPropertyValue('--commits-width')).toBe('340px');

    await fireEvent.keyDown(line, { key: 'ArrowRight' });
    expect(commits.style.getPropertyValue('--commits-width')).toBe('356px');
  });

  it('does not push what the remote would refuse', () => {
    show({ behind: true });

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Pushen' }).disabled).toBe(true);
    expect(screen.getByText(/Erst pullen, dann pushen/)).toBeTruthy();
  });
});
