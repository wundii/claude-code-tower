import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type InstallError, type TextKey } from './bridge';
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

/** The button of a row that leads on, e.g. "Installieren: Rust verstehen". */
const action = (key: TextKey, title: TextKey) => ({
  name: `${t(key, { program: 'cargo' })}: ${t(title)}`,
});

describe('LanguageServersState', () => {
  it('sets PHP up, which switches it on, and only then offers the switch', async () => {
    const servers = await shown();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(t('code.size', { size: '23' }))).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', action('code.setup', 'code.php.title')));

    const toggle = await screen.findByRole('switch', { name: t('code.php.title') });
    expect(screen.getByText(t('code.ready'))).toBeTruthy();
    await fireEvent.click(toggle);
    expect(await screen.findByText(t('code.off'))).toBeTruthy();
    expect(servers.list[0]).toMatchObject({ enabled: false, installed: true });
  });

  it('gets rust-analyzer and cargo in one go and says which it is at', async () => {
    const bridge = createExampleBridge();
    const { installMissingProgram } = bridge;
    let goOn = () => {};
    bridge.installMissingProgram = async (kind) => {
      await new Promise<void>((resolve) => (goOn = resolve));
      return installMissingProgram(kind);
    };
    const servers = await shown(bridge);

    await fireEvent.click(screen.getByRole('button', action('code.setup', 'code.rust.title')));

    expect(await screen.findByText(t('code.step', { step: '2', steps: '2' }))).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      t('code.missing.loading', { program: 'cargo' }),
    );
    expect(screen.queryByRole('switch')).toBeNull();
    servers.percent = 100;
    expect(
      await screen.findByText(t('code.missing.installing', { program: 'cargo' })),
    ).toBeTruthy();

    goOn();
    expect(await screen.findByRole('switch', { name: t('code.rust.title') })).toBeTruthy();
    expect(servers.list[1]).toMatchObject({ enabled: true, installed: true, missing: null });
  });

  it('cannot be switched while cargo is missing, even if it was switched on before', async () => {
    const bridge = createExampleBridge();
    await bridge.enableLanguageServer('rust');
    const servers = await shown(bridge);

    expect(screen.getByText(t('code.missing.program', { program: 'cargo' }))).toBeTruthy();
    expect(screen.queryByRole('switch', { name: t('code.rust.title') })).toBeNull();
    await servers.toggle('rust');
    expect(servers.list[1]?.enabled).toBe(true);

    await fireEvent.click(screen.getByRole('button', action('code.finish', 'code.rust.title')));
    expect(await screen.findByRole('switch', { name: t('code.rust.title') })).toBeTruthy();
  });

  it('shows what the installer said and tries again without loading the rest anew', async () => {
    const bridge = createExampleBridge();
    const { installMissingProgram } = bridge;
    bridge.installMissingProgram = async () => {
      throw { kind: 'failed', reason: 'error: no network' } satisfies InstallError;
    };
    const servers = await shown(bridge);

    await servers.setUp('rust');
    expect(await screen.findByText(t('code.setup_failed'))).toBeTruthy();
    expect(screen.getByText('error: no network')).toBeTruthy();
    expect(servers.list[1]).toMatchObject({ installed: true, missing: 'cargo' });

    bridge.installMissingProgram = installMissingProgram;
    await fireEvent.click(screen.getByRole('button', action('code.retry', 'code.rust.title')));
    expect(await screen.findByRole('switch', { name: t('code.rust.title') })).toBeTruthy();
    expect(screen.queryByText('error: no network')).toBeNull();
  });

  it('says why a program could not be loaded, but not when the user gave up', async () => {
    const bridge = createExampleBridge();
    let failure: InstallError = { kind: 'damaged' };
    bridge.enableLanguageServer = async () => {
      throw failure;
    };
    const servers = await shown(bridge);

    await servers.setUp('php');
    expect((await screen.findByRole('alert')).textContent).toBe(t('code.failed.damaged'));
    expect(servers.setup).toBeNull();

    failure = { kind: 'cancelled' };
    await servers.setUp('php');
    expect(servers.failed).toBeNull();
    expect(servers.stageOf(servers.list[0]!)).toBe('none');
  });

  it('does not go on to cargo when the user gave up in between', async () => {
    const bridge = createExampleBridge();
    const { enableLanguageServer } = bridge;
    bridge.enableLanguageServer = async (kind) => {
      await servers.cancel();
      return enableLanguageServer(kind);
    };
    const servers = await shown(bridge);

    await servers.setUp('rust');

    expect(servers.stageOf(servers.list[1]!)).toBe('missing');
  });

  it('starts one anew that broke off', async () => {
    const bridge = createExampleBridge();
    const { enableLanguageServer, languageServers } = bridge;
    await enableLanguageServer('php');
    bridge.languageServers = async () =>
      (await languageServers()).map((server) =>
        server.kind === 'php' ? { ...server, problem: 'it crashed' } : server,
      );
    await shown(bridge);
    expect(screen.getByText(t('code.not_running', { name: 'PHPantom' }))).toBeTruthy();
    expect(screen.getByText('it crashed')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', action('code.restart', 'code.php.title')));

    expect(await screen.findByText(t('code.ready'))).toBeTruthy();
  });

  it('removes the program from its menu', async () => {
    const servers = await shown();
    await servers.setUp('php');

    await fireEvent.click(
      await screen.findByRole('button', { name: t('code.menu', { name: 'PHPantom' }) }),
    );
    await fireEvent.click(
      screen.getByRole('menuitem', { name: t('code.remove_label', { name: 'PHPantom' }) }),
    );

    await expect.poll(() => servers.list[0]).toMatchObject({ enabled: false, installed: false });
  });
});
