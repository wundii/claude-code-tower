import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_HOOK_TOOLS, type Bridge, type HookTool } from './bridge';
import { HookToolsState } from './hookTools.svelte';
import { createTranslate } from './i18n';
import SettingsHooks from './SettingsHooks.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

const RTK = EXAMPLE_HOOK_TOOLS.find((tool) => tool.name === 'rtk')!;
/** A tool that tells its version and whose source Tower cannot tell. */
const UNNAMED: HookTool = {
  ...RTK,
  source: null,
  sourcePage: null,
  releasePage: null,
  state: { kind: 'unknown' },
};

async function show(tools: HookTool[], bridge: Partial<Bridge> = {}) {
  const hooks = new HookToolsState({
    ...createExampleBridge(),
    hookTools: async () => tools,
    ...bridge,
  } as Bridge);
  await hooks.show();
  render(SettingsHooks, { props: { hooks, t } });

  return hooks;
}

function rowOf(name: string) {
  const row = screen.getAllByRole('listitem').find((item) => item.textContent?.includes(name));

  return within(row!);
}

describe('SettingsHooks', () => {
  it('lists each tool with what it hangs in, its source and its version', async () => {
    await show(EXAMPLE_HOOK_TOOLS);

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(rowOf('rtk').getByText('PreToolUse · Bash')).toBeTruthy();
    expect(rowOf('rtk').getByText('1.2.1').title).toBe(t('hooks.available', { version: '1.3.0' }));
    expect(rowOf('rtk').getByTitle('/home/beispiel/.local/bin/rtk')).toBeTruthy();
    expect(rowOf('guard').getByText('0.4.2').title).toBe(t('hooks.current'));
    expect(rowOf('check.sh').getByText(t('hooks.script'))).toBeTruthy();
    expect(rowOf('check.sh').getByText('–').title).toBe(t('hooks.version_unknown'));
  });

  it('names the updates on top, each with the page of its release', async () => {
    const openLink = vi.fn(async () => true);
    await show(EXAMPLE_HOOK_TOOLS, { openLink });

    expect(screen.getByText(t('hooks.summary_update'))).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: `${t('hooks.release')}: rtk` }));

    expect(openLink).toHaveBeenCalledWith('https://github.com/rtk-ai/rtk/releases/latest');
  });

  it('has no card on top if no tool has an update', async () => {
    await show(EXAMPLE_HOOK_TOOLS.filter((tool) => tool.state.kind !== 'available'));

    expect(screen.queryByText(t('hooks.summary_update'))).toBeNull();
  });

  it('opens the source of a tool in the browser', async () => {
    const openLink = vi.fn(async () => true);
    await show(EXAMPLE_HOOK_TOOLS, { openLink });

    await fireEvent.click(screen.getByRole('button', { name: 'github.com/rtk-ai/rtk' }));
    await fireEvent.click(
      screen.getByRole('button', { name: t('hooks.source.crate', { name: 'claude-guard' }) }),
    );

    expect(openLink.mock.calls).toEqual([
      ['https://github.com/rtk-ai/rtk'],
      ['https://crates.io/crates/claude-guard'],
    ]);
  });

  it('says so if a tool is not found', async () => {
    await show([{ ...UNNAMED, name: 'gone', path: null, version: null }]);

    expect(rowOf('gone').getByText(t('hooks.not_found'))).toBeTruthy();
  });

  it('takes a repository only for a tool with a version and no source Tower found', async () => {
    await show(EXAMPLE_HOOK_TOOLS);

    const changing = screen.getAllByRole('button', { name: /: (check\.sh|guard|rtk)$/ });

    expect(changing.map((button) => button.getAttribute('aria-label'))).toEqual([
      `${t('hooks.release')}: rtk`,
      `${t('hooks.change_source')}: rtk`,
    ]);
  });

  it('keeps the repository the user names and reads the tools anew', async () => {
    const setHookToolRepository = vi.fn(async () => {});
    const hookTools = vi.fn(async () => [UNNAMED]);
    await show([], { hookTools, setHookToolRepository });

    await fireEvent.click(screen.getByRole('button', { name: `${t('hooks.name_source')}: rtk` }));
    await fireEvent.change(screen.getByRole('textbox'), { target: { value: 'rtk-ai/rtk' } });

    await vi.waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(setHookToolRepository).toHaveBeenCalledWith('rtk', 'rtk-ai/rtk');
    expect(hookTools).toHaveBeenCalledTimes(2);
  });

  it('says so at the field if what the user wrote names no repository', async () => {
    await show(EXAMPLE_HOOK_TOOLS);

    await fireEvent.click(screen.getByRole('button', { name: `${t('hooks.change_source')}: rtk` }));
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('rtk-ai/rtk');
    await fireEvent.change(screen.getByRole('textbox'), { target: { value: 'just a name' } });

    expect((await screen.findByRole('alert')).textContent).toBe(t('hooks.error.not_a_repository'));
    expect(screen.getByRole('textbox')).toBeTruthy();
  });

  it('closes the field with Escape and keeps what was named', async () => {
    const setHookToolRepository = vi.fn(async () => {});
    await show(EXAMPLE_HOOK_TOOLS, { setHookToolRepository });

    await fireEvent.click(screen.getByRole('button', { name: `${t('hooks.change_source')}: rtk` }));
    await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(setHookToolRepository).not.toHaveBeenCalled();
  });

  it('says that there are no hooks', async () => {
    await show([]);

    expect(screen.getByRole('status').textContent).toBe(t('hooks.none'));
  });

  it('says that it reads until the tools are there', () => {
    const hooks = new HookToolsState({
      ...createExampleBridge(),
      hookTools: () => new Promise<never>(() => {}),
    } as Bridge);
    void hooks.show();
    render(SettingsHooks, { props: { hooks, t } });

    expect(screen.getByRole('status').textContent).toBe(t('hooks.reading'));
  });
});

describe('HookToolsState', () => {
  it('reads anew each time and shows nothing if that fails', async () => {
    let answer: Promise<HookTool[]> = Promise.resolve(EXAMPLE_HOOK_TOOLS);
    const hooks = new HookToolsState({
      ...createExampleBridge(),
      hookTools: () => answer,
    } as Bridge);

    await hooks.show();
    expect(hooks.list).toEqual(EXAMPLE_HOOK_TOOLS);

    answer = Promise.reject(new Error('no core'));
    await hooks.show();
    expect(hooks.list).toEqual([]);
    expect(hooks.reading).toBe(false);
  });
});
