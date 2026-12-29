import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type MergeRequestMark } from './bridge';
import { EXAMPLE_FORGE_PROJECT } from './bridge/exampleMergeRequests';
import GitLog from './GitLog.svelte';
import { GitLogState } from './gitLog.svelte';
import { commitTime } from './gitTime';
import { GitRemoteState } from './gitRemote.svelte';
import { createTranslate, type Translate } from './i18n';
import type { ToastKind } from './toasts.svelte';

function remoteOf(
  bridge: Bridge,
  log: GitLogState,
  toast: (kind: ToastKind, text: string) => void,
  t: Translate,
) {
  return new GitRemoteState(bridge, {
    t,
    toast,
    isAtWork: () => false,
    onChanged: () => void log.refresh(),
    openLink: () => {},
  });
}

async function show(requests: MergeRequestMark[] = [], onOpenReview = vi.fn()) {
  const bridge = createExampleBridge();
  const { texts } = await bridge.loadAppShell();
  const t = createTranslate(texts);
  const log = new GitLogState(bridge);
  await log.show({ path: '/home/beispiel/Projekte/claude-code-tower', name: 'claude-code-tower' });
  const onOpenFile = vi.fn();
  const toast = vi.fn();
  const remote = remoteOf(bridge, log, toast, t);
  render(GitLog, { props: { log, remote, locale: 'de', t, onOpenFile, requests, onOpenReview } });

  return {
    bridge,
    log,
    t,
    toast,
    remote,
    onOpenFile,
    history: screen.getByRole('listbox', { name: t('git_log.history') }),
    tree: within(screen.getByRole('navigation', { name: t('git_log.tree.label') })),
    detail: within(screen.getByRole('region', { name: t('git_log.detail.label') })),
  };
}

const NEWEST = 'Projektübersicht zeigt die letzten Änderungen';

describe('GitLog', () => {
  it('shows branches, history and the checked out commit with its files', async () => {
    const { history, tree, detail, t } = await show();

    expect(within(history).getAllByRole('option')).toHaveLength(25);
    expect(history.querySelectorAll('svg')).toHaveLength(25);
    expect(within(history).getAllByText(t('git_log.not_pushed'))).toHaveLength(2);
    expect(tree.getByRole('button', { name: /^main – ausgecheckt – 4 voraus$/ })).toBeTruthy();
    expect(tree.getByRole('button', { name: /settings\/layout – Kein Upstream/ })).toBeTruthy();
    expect(tree.queryByText('v0.6.0')).toBeNull();

    expect(await detail.findByRole('heading', { name: NEWEST })).toBeTruthy();
    expect(detail.getByText('RecentChanges.svelte')).toBeTruthy();
    expect(detail.getByTitle(/vorher ui\/src\/lib\/ProjectPage\.svelte/)).toBeTruthy();
  });

  it('moves through the history with the keyboard', async () => {
    const { history, log, detail } = await show();

    await fireEvent.keyDown(history, { key: 'ArrowDown' });
    expect(log.active).toBe(log.commits[1]!.id);
    expect(
      await detail.findByRole('heading', { name: "Merge branch 'feature/usage'" }),
    ).toBeTruthy();

    await fireEvent.keyDown(history, { key: 'End' });
    expect(log.active).toBe(log.commits.at(-1)!.id);
    await fireEvent.keyDown(history, { key: 'ArrowDown' });
    expect(log.active).toBe(log.commits.at(-1)!.id);

    await fireEvent.keyDown(history, { key: 'Home' });
    await fireEvent.keyDown(history, { key: 'ArrowDown', shiftKey: true });
    expect(await detail.findByText('2 Commits gewählt')).toBeTruthy();
  });

  it('shows how a file differs and goes back step by step with Escape', async () => {
    const { detail, log, onOpenFile, t } = await show();

    await fireEvent.click(await detail.findByText('project.rs'));
    const diff = within(await screen.findByRole('region', { name: /project\.rs/ }));
    expect(diff.getByText(/truncate/)).toBeTruthy();
    await fireEvent.click(diff.getByRole('button', { name: t('files.edit') }));
    expect(onOpenFile).toHaveBeenCalledWith(
      '/home/beispiel/Projekte/claude-code-tower/crates/tower-core/src/project.rs',
      '/home/beispiel/Projekte/claude-code-tower',
      // Which of the lines the commit changed goes along: only those are marked.
      expect.objectContaining({ from: expect.any(Number), edits: expect.anything() }),
    );

    await fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(log.open).toBeNull();
    expect(log.project).not.toBeNull();
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(log.project).toBeNull();
  });

  it('does not offer to open a file that is not there today', async () => {
    const { detail, t } = await show();

    await fireEvent.click(await detail.findByText('oldChanges.ts'));

    expect(await screen.findByText(t('files.diff.none'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('files.edit') })).toBeNull();
  });

  it('goes from file to file in the diff and shows it side by side on request', async () => {
    const { detail, t } = await show();
    await fireEvent.click(await detail.findByText('project.rs'));
    const diff = within(await screen.findByRole('region', { name: /project\.rs/ }));
    expect(document.querySelector('.pair')).toBeNull();

    await fireEvent.click(diff.getByRole('button', { name: t('git_log.diff.split') }));
    expect(document.querySelector('.pair')).not.toBeNull();

    await fireEvent.click(diff.getByText('CHANGELOG.md'));
    expect(await screen.findByRole('region', { name: /CHANGELOG\.md/ })).toBeTruthy();
    expect(document.querySelector('.pair')).not.toBeNull();
    expect(diff.getByTitle(/^CHANGELOG\.md – /).getAttribute('aria-current')).toBe('true');

    await fireEvent.click(diff.getByRole('button', { name: t('git_log.diff.lines') }));
    expect(document.querySelector('.pair')).toBeNull();
  });

  it('marks a branch as a favorite, at its row and in its menu', async () => {
    const { tree, t } = await show();
    const rows = () => tree.getAllByRole('button', { name: /^origin\/fix\/search/ });
    const label = `${t('git_log.tree.favorite')}: origin/fix/search`;
    expect(tree.queryByText(t('favorites.title'))).toBeNull();

    await fireEvent.click(tree.getByRole('button', { name: label }));

    expect(tree.getByText(t('favorites.title'))).toBeTruthy();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]!.textContent).toContain('origin/fix/search');

    const menu = t('git_log.tree.menu', { name: 'origin/fix/search' });
    await fireEvent.click(tree.getAllByRole('button', { name: menu })[0]!);
    await fireEvent.click(tree.getByRole('menuitem', { name: t('git_log.tree.no_favorite') }));
    expect(tree.queryByText(t('favorites.title'))).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('pulls a branch from its row and shows that it is level then', async () => {
    const { tree, toast, t } = await show();
    const pull = (branch: string) =>
      tree.queryByRole<HTMLButtonElement>('button', {
        name: t('git_log.remote.pull_branch', { branch }),
      });
    const push = (branch: string) =>
      tree.queryByRole('button', { name: t('git_log.remote.push_branch', { branch }) });
    // Only what has something to pull or to push has its button in the row.
    expect(pull('settings/layout')).toBeNull();
    expect(pull('main')).toBeNull();
    expect(push('main')).not.toBeNull();
    expect(push('settings/layout')).not.toBeNull();
    expect(push('fix/scroll')).toBeNull();
    expect(tree.getByText('↓2')).toBeTruthy();

    await fireEvent.click(pull('fix/scroll')!);

    await waitFor(() => expect(tree.queryByText('↓2')).toBeNull());
    expect(pull('fix/scroll')).toBeNull();
    expect(toast).toHaveBeenCalledWith('success', 'fix/scroll: neue Commits gepullt: 2');
  });

  it('shows at its row that a branch is being pulled', async () => {
    const { bridge, tree, t } = await show();
    let done = () => {};
    bridge.gitPull = () => new Promise((resolve) => (done = () => resolve({ commits: 2 })));
    const branch = 'fix/scroll';

    await fireEvent.click(
      tree.getByRole('button', { name: t('git_log.remote.pull_branch', { branch }) }),
    );
    const row = tree.getByRole('button', { name: /^fix\/scroll – 2 zurück/ });
    expect(row.querySelector('.turning')).not.toBeNull();
    expect(document.querySelectorAll('nav .turning')).toHaveLength(1);

    done();
    await waitFor(() => expect(document.querySelector('nav .turning')).toBeNull());
  });

  it('says that it reads while Git takes its time', async () => {
    const bridge = { ...createExampleBridge(), gitRefs: () => new Promise<null>(() => {}) };
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const log = new GitLogState(bridge);
    void log.show({ path: '/p', name: 'p' });
    await waitFor(() => expect(log.opening).toBe(true));
    const remote = remoteOf(bridge, log, vi.fn(), t);
    render(GitLog, { props: { log, remote, locale: 'de', t, onOpenFile: vi.fn() } });

    expect(screen.getByText(t('git_log.reading'))).toBeTruthy();
    expect(screen.queryByText(t('git_log.failed'))).toBeNull();
  });

  it('fetches from the header, and what runs there can be stopped', async () => {
    const { bridge, toast, t } = await show();
    let refuse = (_: unknown) => {};
    bridge.gitFetch = () => new Promise((_, reject) => (refuse = reject));
    bridge.gitCancel = vi.fn(async () =>
      refuse({ problem: { kind: 'cancelled' }, output: 'killed' }),
    );
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: t('git_log.remote.fetch'),
    });

    await fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(screen.getByText(t('git_log.remote.fetching'))).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.cancel') }));

    await waitFor(() => expect(button.disabled).toBe(false));
    expect(toast).toHaveBeenCalledWith('info', t('git_log.problem.cancelled'), undefined);
  });

  it('filters by a branch with a click and goes to its commit with a double click', async () => {
    const { tree, log, history } = await show();
    const branch = tree.getByRole('button', { name: /^origin\/fix\/search/ });

    await fireEvent.click(branch, { detail: 1 });
    await waitFor(() => expect(log.commits[0]!.subject).toBe('Suche findet Wörter mit Umlauten'));
    expect(history.querySelector('svg')).toBeNull();

    await fireEvent.click(branch, { detail: 2 });
    await fireEvent.dblClick(branch);
    expect(log.filters.refs).toHaveLength(1);
    await waitFor(() => expect(log.wanted?.id).toBe(log.commits[0]!.id));
  });

  it('narrows to an author and takes the filter away at its chip', async () => {
    const { log, t } = await show();

    await fireEvent.click(screen.getByRole('button', { name: t('git_log.filter.author') }));
    expect(await screen.findByLabelText('Ich (Ada Beispiel)')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Grace Muster'));
    await waitFor(() =>
      expect(log.commits.every(({ author }) => author === 'Grace Muster')).toBe(true),
    );

    // Escape closes the panel, not the log.
    await fireEvent.keyDown(screen.getByLabelText('Grace Muster'), { key: 'Escape' });
    expect(log.project).not.toBeNull();

    await fireEvent.click(
      screen.getByRole('button', { name: t('git_log.filter.remove', { name: 'Grace Muster' }) }),
    );
    await waitFor(() => expect(log.commits).toHaveLength(25));
  });

  it('finds paths to narrow to', async () => {
    const { log, t } = await show();

    await fireEvent.click(screen.getByRole('button', { name: t('git_log.filter.path') }));
    expect(screen.getByText(t('git_log.filter.path_hint'))).toBeTruthy();
    const field = screen.getByRole('searchbox', { name: t('git_log.filter.path') });
    await fireEvent.input(field, { target: { value: 'usage' } });
    await fireEvent.click(await screen.findByLabelText('src/usage.ts'));

    await waitFor(() => expect(log.commits).toHaveLength(3));
  });

  it('says that nothing matches and offers to reset the filters', async () => {
    const { log, t } = await show();

    await log.narrow({ text: 'gibt es nicht' });

    expect(await screen.findByText(t('git_log.none'))).toBeTruthy();
    expect(screen.getByText(t('git_log.detail.nothing'))).toBeTruthy();
    await fireEvent.click(screen.getAllByText(t('git_log.filter.reset'))[0]!);
    await waitFor(() => expect(log.commits).toHaveLength(25));
  });

  it('says so if Git is missing', async () => {
    const bridge = { ...createExampleBridge(), gitRefs: async () => null };
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const log = new GitLogState(bridge);
    await log.show({ path: '/p', name: 'p' });
    const remote = remoteOf(bridge, log, vi.fn(), t);
    render(GitLog, { props: { log, remote, locale: 'de', t, onOpenFile: vi.fn() } });

    expect(screen.getByText(t('git_log.failed'))).toBeTruthy();
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('commitTime', () => {
  it('gives only the time for a commit of today', () => {
    const at = new Date(2026, 11, 5, 16, 20);

    expect(commitTime(at.getTime() / 1000, 'de', new Date(2026, 11, 5, 18))).toBe('16:20');
    expect(commitTime(at.getTime() / 1000, 'de', new Date(2026, 11, 6))).toBe('05.12.2026, 16:20');
  });

  it('marks open merge requests and shows a card at their commit', async () => {
    const marks = await createExampleBridge().mergeRequestMarks(EXAMPLE_FORGE_PROJECT);
    const onOpenReview = vi.fn();
    const { history, detail, log, t } = await show(marks, onOpenReview);

    const pdf = marks.find((mark) => mark.number === 482)!;
    const row = within(history).getAllByText('!482')[0]!.closest('[role="option"]')!;
    expect(row.querySelector('.mark.request.reviewer')).toBeTruthy();

    log.pick(pdf.head, 'alone');
    const card = await detail.findByRole('group', {
      name: t('mr.card.label', { reference: '!482' }),
    });
    await fireEvent.click(within(card).getByRole('button', { name: t('mr.card.open') }));
    expect(onOpenReview).toHaveBeenCalledWith(482);
  });
});
