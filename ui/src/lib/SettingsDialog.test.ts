import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { AccountsState } from './accounts.svelte';
import { createExampleBridge } from './bridge';
import { DictationSetupState } from './dictationSetup.svelte';
import { ForgeLoginsState } from './forgeLogins.svelte';
import { HookToolsState } from './hookTools.svelte';
import { createTranslate } from './i18n';
import { KeptSwitch } from './keptSwitch.svelte';
import { LinkSetupState } from './linkSetup.svelte';
import { NewSessionState } from './newSession.svelte';
import { PluginUpdatesState } from './pluginUpdates.svelte';
import { SettingsState } from './settings.svelte';
import type { Rubric } from './settingsIndex';
import SettingsDialog from './SettingsDialog.svelte';
import { TextSizeState } from './textSize.svelte';

async function show(rubric?: Rubric) {
  const bridge = createExampleBridge();
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const told = vi.fn();
  const dictation = new DictationSetupState(bridge, told);
  const newSession = new NewSessionState(bridge, vi.fn());
  const plugins = new PluginUpdatesState(bridge);
  await plugins.check();
  const settings = new SettingsState({
    accounts: new AccountsState(bridge),
    dictation,
    links: new LinkSetupState(bridge),
    forges: new ForgeLoginsState(bridge),
    plugins,
    hooks: new HookToolsState(bridge),
    newSession,
  });
  const apply = vi.fn();
  const bashChanges = new KeptSwitch('bash', true);
  const gitLogSplit = new KeptSwitch('split', false);
  settings.open(rubric);
  render(SettingsDialog, {
    props: { settings, textSize: new TextSizeState(apply), bashChanges, gitLogSplit, t },
  });
  // What the core answers is there.
  await vi.waitFor(() => expect(dictation.setup).not.toBeNull());

  const search = (text: string) =>
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: text } });
  const headings = (level: number) =>
    screen.queryAllByRole('heading', { level }).map((heading) => heading.textContent?.trim());

  return {
    t,
    settings,
    dictation,
    told,
    apply,
    bashChanges,
    gitLogSplit,
    newSession,
    search,
    headings,
  };
}

describe('SettingsDialog', () => {
  it('sets how Tower looks', async () => {
    const { t, apply, bashChanges, gitLogSplit } = await show();

    await fireEvent.click(screen.getByRole('radio', { name: t('app.text_size.large') }));
    expect(apply).toHaveBeenLastCalledWith(1.15);
    await fireEvent.click(screen.getByRole('switch', { name: t('console.changes.show') }));
    expect(bashChanges.on).toBe(false);

    const diff = within(screen.getByRole('radiogroup', { name: t('settings.git_diff') }));
    await fireEvent.click(diff.getByRole('radio', { name: t('git_log.diff.split') }));
    expect(gitLogSplit.on).toBe(true);
    await fireEvent.keyDown(diff.getByRole('radio', { name: t('git_log.diff.split') }), {
      key: 'ArrowLeft',
    });
    expect(gitLogSplit.on).toBe(false);
  });

  it('goes from rubric to rubric and opens at the last one again', async () => {
    const { t, settings, headings } = await show();
    expect(headings(3)).toEqual([t('settings.rubric.display')]);

    const nav = within(screen.getByRole('navigation', { name: t('settings.rubrics') }));
    await fireEvent.click(nav.getByRole('button', { name: t('accounts.title') }));
    expect(headings(3)).toEqual([t('accounts.title')]);
    expect(await screen.findByText('/home/beispiel/.claude')).toBeTruthy();

    settings.close();
    settings.open();
    expect(settings.rubric).toBe('accounts');
  });

  it('lists the rubrics by their name', async () => {
    const { t } = await show();

    const nav = within(screen.getByRole('navigation', { name: t('settings.rubrics') }));
    const names = nav.getAllByRole('button').map((button) => button.textContent?.trim());

    expect(names).toEqual([
      'Accounts',
      'Anzeige',
      'Diktieren',
      'Hooks',
      'Links',
      'Merge Requests',
      'Plugins',
      'Sessions',
    ]);
  });

  it('finds settings in all rubrics, also by other words', async () => {
    const { t, search, headings } = await show();

    await search('diff');
    expect(headings(4)).toEqual([t('console.changes.show'), t('settings.git_diff')]);
    expect(document.querySelector('mark')?.textContent).toBe('Diff');

    await search('npu');
    expect(headings(3)).toEqual([t('dictation.setup.title')]);
    expect(headings(4)).toEqual([t('dictation.setup.device_title')]);

    await search('github');
    expect(screen.getByText(t('settings.links_need_browser'))).toBeTruthy();

    await search('werkzeug');
    expect(headings(3)).toEqual([t('settings.rubric.hooks')]);
    expect(await screen.findByTitle('/home/beispiel/.local/bin/rtk')).toBeTruthy();

    await search('gibt es nicht');
    expect(screen.getByText(t('settings.none'))).toBeTruthy();
  });

  it('sets the model new sessions start with', async () => {
    const { t, newSession } = await show('sessions');
    const label = t('settings.default_model');

    await fireEvent.click(screen.getByRole('button', { name: `${label}: Fable` }));
    await fireEvent.click(screen.getByRole('option', { name: 'Sonnet' }));

    expect(newSession.defaultModel).toBe('sonnet');
    expect(newSession.model).toBe('sonnet');
  });

  it('empties the search with Escape before it closes', async () => {
    const { settings, search } = await show();
    await search('taste');

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(settings.query).toBe('');
    expect(settings.shown).toBe(true);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(settings.shown).toBe(false);
  });

  it('tells how loading a model ended only if dictation is not in view', async () => {
    const { settings, dictation, told } = await show('dictation');
    await dictation.loadModel('turboQ5');
    expect(told).not.toHaveBeenCalled();

    settings.go('display');
    await dictation.loadModel('turboQ8');
    expect(told).toHaveBeenCalledWith(null);
  });

  it('shows where Tower is signed in at GitLab and GitHub, and signs in and out', async () => {
    const { t } = await show('mergeRequests');

    expect(await screen.findByText('gitlab.beispiel.de · GitLab')).toBeTruthy();
    expect(
      screen.getByText(
        `${t('forges.signed_in', { user: 'beispiel (Erika Beispiel)' })}, ${t('forges.way.ssh')}`,
      ),
    ).toBeTruthy();
    expect(screen.getByText(t('forges.signed_out'))).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('forges.sign_out') }));
    await vi.waitFor(() => expect(screen.getAllByText(t('forges.signed_out'))).toHaveLength(2));
  });

  it('asks for a token where Tower cannot sign in by itself', async () => {
    const { t } = await show('mergeRequests');
    await screen.findByText('github.com · GitHub');
    const signIn = screen.getAllByRole('button', { name: t('forges.sign_in') });

    await fireEvent.click(signIn.at(-1)!);
    const field = await screen.findByLabelText(t('forges.token'));
    expect(screen.getByText(t('forges.needs_token'))).toBeTruthy();

    await fireEvent.input(field, { target: { value: 'falsch' } });
    await fireEvent.submit(field.closest('form')!);
    expect(
      await screen.findByText(t('forges.error.rejected', { host: 'github.com' })),
    ).toBeTruthy();

    await fireEvent.input(field, { target: { value: 'ghp_richtig' } });
    await fireEvent.submit(field.closest('form')!);
    expect(
      await screen.findByText(
        `${t('forges.signed_in', { user: 'beispiel' })}, ${t('forges.way.manual')}`,
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText(t('forges.token'))).toBeNull();
  });

  it('finds the sign-in at GitLab under the word token', async () => {
    const { t, search, headings } = await show();

    await search('token');

    expect(headings(3)).toContain(t('settings.rubric.merge_requests'));
  });

  it('lists the plugins of Claude Code with a button that copies the command of an update', async () => {
    await show('plugins');

    expect(screen.getAllByText('phoenix-framework')).toHaveLength(2);
    expect(screen.getByText('esdb')).toBeTruthy();
    expect(
      screen.getByTitle('claude plugin update phoenix-framework@fastbill-internal'),
    ).toBeTruthy();
  });
});
