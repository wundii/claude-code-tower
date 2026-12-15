import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { AccountsState } from './accounts.svelte';
import { createExampleBridge } from './bridge';
import { DictationSetupState } from './dictationSetup.svelte';
import { createTranslate } from './i18n';
import { KeptSwitch } from './keptSwitch.svelte';
import { LinkSetupState } from './linkSetup.svelte';
import { SettingsState } from './settings.svelte';
import type { Rubric } from './settingsIndex';
import SettingsDialog from './SettingsDialog.svelte';
import { TextSizeState } from './textSize.svelte';

async function show(rubric?: Rubric) {
  const bridge = createExampleBridge();
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const told = vi.fn();
  const dictation = new DictationSetupState(bridge, told);
  const settings = new SettingsState({
    accounts: new AccountsState(bridge),
    dictation,
    links: new LinkSetupState(bridge),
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

  return { t, settings, dictation, told, apply, bashChanges, gitLogSplit, search, headings };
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

    await search('gibt es nicht');
    expect(screen.getByText(t('settings.none'))).toBeTruthy();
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
});
