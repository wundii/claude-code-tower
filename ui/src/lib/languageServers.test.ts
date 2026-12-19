import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type InstallError } from './bridge';
import { createTranslate } from './i18n';
import { LanguageServersState } from './languageServers.svelte';
import SettingsCode from './SettingsCode.svelte';

const bridge0 = createExampleBridge();
const t = createTranslate((await bridge0.loadAppShell()).texts);

async function shown(bridge = createExampleBridge()) {
  const servers = new LanguageServersState(bridge);
  await servers.show();
  render(SettingsCode, { props: { servers, t } });
  return servers;
}

describe('LanguageServersState', () => {
  it('switches PHP on, which loads PHPantom, and off again', async () => {
    const servers = await shown();
    expect(screen.getByText(t('code.not_installed', { size: '23' }))).toBeTruthy();

    await fireEvent.click(screen.getByRole('switch', { name: t('code.php.title') }));
    await expect.poll(() => servers.list[0]?.enabled).toBe(true);
    expect(await screen.findByText(t('code.installed', { version: '1.1.0' }))).toBeTruthy();

    await servers.toggle('php');
    expect(servers.list[0]).toMatchObject({ enabled: false, installed: true });
  });

  it('offers Rust with rust-analyzer and says that it does not run without cargo', async () => {
    await shown();

    expect(screen.getByRole('switch', { name: t('code.rust.title') })).toBeTruthy();
    expect(screen.queryAllByText(t('code.missing.program', { program: 'cargo' }))).toHaveLength(1);
    expect(
      screen.queryAllByRole('button', { name: t('code.missing.install', { program: 'cargo' }) }),
    ).toHaveLength(1);
  });

  it('installs cargo, after which the hint is gone', async () => {
    const servers = await shown();

    await fireEvent.click(
      screen.getByRole('button', { name: t('code.missing.install', { program: 'cargo' }) }),
    );

    await expect.poll(() => servers.list[1]?.missing).toBeNull();
    expect(screen.queryByText(t('code.missing.program', { program: 'cargo' }))).toBeNull();
    expect(servers.installing).toBeNull();
  });

  it('says why cargo could not be installed, but not when the user gave up', async () => {
    const bridge = createExampleBridge();
    let failure: InstallError = { kind: 'failed', reason: 'error: no network' };
    bridge.installMissingProgram = async () => {
      throw failure;
    };
    const servers = await shown(bridge);

    await servers.installMissing('rust');
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      t('code.missing.failed', { program: 'cargo', reason: 'error: no network' }),
    );
    expect(servers.list[1]?.missing).toBe('cargo');

    failure = { kind: 'cancelled' };
    await servers.installMissing('rust');
    expect(servers.installFailed).toBeNull();
  });

  it('removes the program and switches off', async () => {
    const servers = await shown();
    await servers.toggle('php');

    await fireEvent.click(
      screen.getByRole('button', { name: t('code.remove_label', { name: 'PHPantom' }) }),
    );

    await expect.poll(() => servers.list[0]).toMatchObject({ enabled: false, installed: false });
  });

  it('says why a program could not be loaded, but not when the user gave up', async () => {
    const bridge = createExampleBridge();
    let failure: InstallError = { kind: 'damaged' };
    bridge.enableLanguageServer = async () => {
      throw failure;
    };
    const servers = await shown(bridge);

    await servers.toggle('php');
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      t('code.failed.damaged'),
    );
    expect(servers.loading).toBeNull();

    failure = { kind: 'cancelled' };
    await servers.toggle('php');
    expect(servers.failed).toBeNull();
  });
});
