// The account a new session is to run on: the choice in the "new session" dialog.
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import NewSessionDialog from './NewSessionDialog.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge, Project } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { createTranslate } from './i18n';
import { NewSessionState } from './newSession.svelte';
import { SessionsState } from './sessions.svelte';

const project: Project = {
  path: EXAMPLE_PROJECT_WITH_SESSIONS,
  name: 'claude-code-tower',
  folderMissing: false,
  branch: null,
  stashes: 0,
};

/** A bridge that knows a second account, `arbeit`. */
async function bridgeWithTwoAccounts(): Promise<Bridge> {
  const bridge = createExampleBridge();
  await bridge.addAccount('arbeit', '/home/beispiel/.claude-arbeit');
  return bridge;
}

async function show(bridge: Bridge) {
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const onChoose = vi.fn();
  const dialog = new NewSessionState(bridge, onChoose);
  render(NewSessionDialog, { props: { dialog, t, locale: shell.locale } });

  return { dialog, t, onChoose };
}

describe('the account of a new session', () => {
  it('is not asked for while there is only one account', async () => {
    const { dialog, t } = await show(createExampleBridge());

    await dialog.open(project);

    expect(await screen.findByText(t('sessions.new.fresh.title'))).toBeTruthy();
    expect(screen.queryByText(t('accounts.pick'))).toBeNull();
  });

  it('can be picked once there is more than one, with the main one picked first', async () => {
    const { dialog, t } = await show(await bridgeWithTwoAccounts());

    await dialog.open(project);

    const name = `${t('accounts.pick')}: main`;
    await fireEvent.click(await screen.findByRole('button', { name }));
    const options = screen.getAllByRole('option').map((option) => option.textContent.trim());
    expect(options).toEqual(['main', 'arbeit']);
  });

  it('shows the earlier sessions of the picked account', async () => {
    const { dialog, t } = await show(await bridgeWithTwoAccounts());
    await dialog.open(project);
    expect(dialog.sessions.length).toBeGreaterThan(0);

    const name = `${t('accounts.pick')}: main`;
    await fireEvent.click(await screen.findByRole('button', { name }));
    await fireEvent.click(screen.getByRole('option', { name: 'arbeit' }));

    expect(await screen.findByText(t('sessions.new.resume.empty'))).toBeTruthy();
    expect(dialog.account).toBe('arbeit');
  });

  it('goes with a fresh start and with a session that is taken up', async () => {
    const bridge = await bridgeWithTwoAccounts();
    const onChoose = vi.fn();
    const dialog = new NewSessionState(bridge, onChoose);

    await dialog.open(project);
    await dialog.pickAccount('arbeit');
    dialog.startFresh();

    expect(onChoose).toHaveBeenLastCalledWith({
      kind: 'fresh',
      project,
      account: 'arbeit',
      model: 'fable',
    });

    await dialog.open(project);
    const session = dialog.sessions.find((candidate) => !candidate.runningOutside)!;
    dialog.resume(session);

    expect(onChoose).toHaveBeenLastCalledWith({ kind: 'resume', project, session });
  });

  it('is the main one again whenever the dialog opens', async () => {
    const dialog = new NewSessionState(await bridgeWithTwoAccounts(), vi.fn());
    await dialog.open(project);
    await dialog.pickAccount('arbeit');
    dialog.close();

    await dialog.open(project);

    expect(dialog.account).toBeUndefined();
    expect(dialog.sessions.length).toBeGreaterThan(0);
  });

  it('ignores sessions that arrive after another account was picked', async () => {
    const example = await bridgeWithTwoAccounts();
    const earlier = await example.listResumableSessions(project.path);
    let finishMain: () => void = () => {};
    const slow: Bridge = {
      ...example,
      listResumableSessions: (_path, account) =>
        account === undefined
          ? new Promise((resolve) => (finishMain = () => resolve(earlier)))
          : Promise.resolve([]),
    };
    const dialog = new NewSessionState(slow, vi.fn());

    const opened = dialog.open(project);
    await dialog.pickAccount('arbeit');
    finishMain();
    await opened;

    expect(dialog.sessions).toEqual([]);
    expect(dialog.loading).toBe(false);
  });

  it('is handed to the core when the session is opened', async () => {
    const bridge = await bridgeWithTwoAccounts();
    const startFresh = vi.spyOn(bridge, 'startFreshSession');
    const resume = vi.spyOn(bridge, 'resumeSession');
    const sessions = new SessionsState(bridge);
    const [earlier] = await bridge.listResumableSessions(project.path);

    await sessions.open({ kind: 'fresh', project, account: 'arbeit' });
    await sessions.open({ kind: 'resume', project, session: earlier!, account: 'arbeit' });

    expect(startFresh).toHaveBeenCalledWith(project.path, 'arbeit', undefined);
    expect(resume).toHaveBeenCalledWith(project.path, earlier!.sessionId, earlier!.title, 'arbeit');
  });
});
