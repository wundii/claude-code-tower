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

  it('lists the plugins with version and state, and counts the updates', async () => {
    const t = await shown(EXAMPLE_PLUGINS);

    expect(screen.getByRole('region', { name: t('plugins.title') })).toBeTruthy();
    expect(screen.getByText('phoenix-framework')).toBeTruthy();
    expect(screen.getByText('3.6.0')).toBeTruthy();
    expect(screen.getByText(t('plugins.available', { version: '3.7.0' }))).toBeTruthy();
    expect(screen.getAllByText(t('plugins.current'))).toHaveLength(2);
    expect(screen.getByText(t('plugins.summary_updates', { count: '1' }))).toBeTruthy();
    expect(screen.getByText(t('plugins.update_hint'))).toBeTruthy();
    expect(
      screen.queryByText(t('plugins.stale', { marketplaces: '' }), { exact: false }),
    ).toBeNull();
    expect(screen.queryByText(/m, n/)).toBeNull();
  });

  it('copies the command that updates a plugin', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const t = await shown(EXAMPLE_PLUGINS);

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.copy') }));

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
    expect(screen.getByText(t('plugins.unknown'))).toBeTruthy();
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
