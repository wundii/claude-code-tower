import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, EXAMPLE_PLUGINS, type Bridge, type PluginCheck } from './bridge';
import { createTranslate } from './i18n';
import PluginUpdates from './PluginUpdates.svelte';
import { PluginUpdatesState } from './pluginUpdates.svelte';

async function shown(found: PluginCheck | null, checking = false) {
  const bridge = createExampleBridge();
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const plugins = new PluginUpdatesState({
    ...bridge,
    checkPluginUpdates: async () => found,
  } as Bridge);
  plugins.found = found;
  plugins.checking = checking;
  render(PluginUpdates, { props: { plugins, t } });

  return t;
}

describe('PluginUpdates', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the update on top and lists all plugins by name below', async () => {
    const t = await shown(EXAMPLE_PLUGINS);

    expect(screen.getByRole('region', { name: t('plugins.title') })).toBeTruthy();
    expect(screen.getByText(t('plugins.summary_update'))).toBeTruthy();
    expect(screen.getByTitle(t('plugins.available', { version: '3.7.0' })).textContent).toContain(
      '3.6.0',
    );
    expect(screen.getByText(t('plugins.update_hint'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('plugins.copy_all') })).toBeNull();
    expect([...document.querySelectorAll('li .name')].map((name) => name.textContent)).toEqual([
      'esdb',
      'frontend-design',
      'phoenix-framework',
    ]);
    expect(document.querySelector('li.available .version')?.textContent?.trim()).toBe('3.6.0');
    expect(
      screen.queryByText(t('plugins.stale', { marketplaces: '' }), { exact: false }),
    ).toBeNull();
  });

  it('copies the commands of all updates at once when there are several', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const update = (name: string) => ({
      id: `${name}@m`,
      name,
      marketplace: 'm',
      version: '1.0.0',
      state: { kind: 'available', version: '1.1.0', command: `claude plugin update ${name}@m` },
    });
    const t = await shown({
      unreachable: [],
      plugins: [update('a'), update('b')] as PluginCheck['plugins'],
    });

    expect(screen.getByText(t('plugins.summary_updates', { count: '2' }))).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('plugins.copy_all') }));

    expect(writeText).toHaveBeenCalledWith('claude plugin update a@m && claude plugin update b@m');
  });

  it('copies the command that updates a plugin', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const t = await shown(EXAMPLE_PLUGINS);

    await fireEvent.click(screen.getByRole('button', { name: t('plugins.copy_command') }));

    expect(writeText).toHaveBeenCalledWith(
      'claude plugin update phoenix-framework@fastbill-internal',
    );
    expect(await screen.findByRole('button', { name: t('console.code.copied') })).toBeTruthy();
  });

  it('says that all are up to date, and when the catalogs are not fresh', async () => {
    const t = await shown({
      unreachable: ['m', 'n'],
      plugins: [
        { id: 'a@m', name: 'a', marketplace: 'm', version: '1.0.0', state: { kind: 'current' } },
        { id: 'b@m', name: 'b', marketplace: 'm', version: '1.0.0', state: { kind: 'unknown' } },
        {
          id: 'c@m',
          name: 'c',
          marketplace: 'm',
          version: '1.0.0',
          state: { kind: 'available', version: null, command: 'claude plugin update c@m' },
        },
      ].slice(0, 2) as PluginCheck['plugins'],
    });

    expect(screen.getByText(t('plugins.summary_current', { count: '2' }))).toBeTruthy();
    expect(screen.getByTitle(t('plugins.unknown')).textContent?.trim()).toBe('1.0.0');
    expect(screen.getByText(t('plugins.stale', { marketplaces: 'm, n' }))).toBeTruthy();
    expect(screen.queryByText(t('plugins.update_hint'))).toBeNull();
  });

  it('names an update without a version', async () => {
    const t = await shown({
      unreachable: [],
      plugins: [
        {
          id: 'c@m',
          name: 'c',
          marketplace: 'm',
          version: '1.0.0',
          state: { kind: 'available', version: null, command: 'claude plugin update c@m' },
        },
      ],
    });

    expect(screen.getByText(t('plugins.available_unnamed'))).toBeTruthy();
  });

  it('stands in for the plugins with placeholders while it checks', async () => {
    const t = await shown(null, true);

    expect(screen.getByRole('status').textContent).toBe(t('plugins.checking'));
    expect(document.querySelectorAll('.skeleton-bar').length).toBeGreaterThan(0);
  });

  it('shows nothing if there are no plugins', async () => {
    const t = await shown(null);

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('region', { name: t('plugins.title') })).toBeNull();
  });
});
