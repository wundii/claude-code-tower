import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge/example';
import type { ClaudeInGame, GameHost } from './fundboot/fundboot';
import { GameState } from './game.svelte';
import GameDialog from './GameDialog.svelte';
import { createTranslate } from './i18n';

const AT_WORK: ClaudeInGame = { app: 'work', clock: 60, used: 20, prog: 2 };

async function show(claude: () => ClaudeInGame = () => AT_WORK) {
  const bridge = createExampleBridge();
  await bridge.keepGameState('{"glimmer":3}');
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const game = new GameState(bridge);
  game.open();
  const hosts: GameHost[] = [];
  const running = { set: vi.fn(), problems: [], stop: vi.fn() };
  const load = async () => async (_canvas: HTMLCanvasElement, host: GameHost) => {
    hosts.push(host);
    return running;
  };
  const view = render(GameDialog, { props: { game, claude, t, load } });
  await waitFor(() => expect(hosts).toHaveLength(1));

  return { bridge, game, host: hosts[0]!, running, t, view };
}

describe('GameDialog', () => {
  it('starts the game with what the user reached and how Claude stands', async () => {
    const { host } = await show();

    expect(host.saved).toBe('{"glimmer":3}');
    expect(Object.fromEntries(new URLSearchParams(host.start))).toEqual({
      app: 'work',
      clock: '60',
      used: '20',
      p: '2',
    });
    expect(host.quiet).toBe(false);
  });

  it('opens over the whole window', async () => {
    const { host, t } = await show();

    expect(host.keys.style.width).toBe('100%');
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.whole') }));
    expect(host.keys.style.width).not.toBe('100%');
  });

  it('rings no bell for a session that was done before', async () => {
    const { host } = await show(() => ({ ...AT_WORK, app: 'done' }));

    expect(host.quiet).toBe(true);
  });

  it('keeps what the game saves', async () => {
    const { bridge, game, host } = await show();

    host.save('{"glimmer":4}');

    await game.load();
    expect(await bridge.loadGameState()).toBe('{"glimmer":4}');
  });

  it('closes with Escape, but not when the game took the key', async () => {
    const { game, host } = await show();
    const back = (event: Event) => event.preventDefault();
    host.keys.addEventListener('keydown', back);

    await fireEvent.keyDown(host.keys, { key: 'Escape' });
    expect(game.shown).toBe(true);

    host.keys.removeEventListener('keydown', back);
    await fireEvent.keyDown(host.keys, { key: 'Escape' });
    expect(game.shown).toBe(false);
  });

  it('stops the game when it is closed', async () => {
    const { running, view } = await show();

    view.unmount();

    expect(running.stop).toHaveBeenCalled();
  });

  it('calls off a start when it is closed before the game is ready', async () => {
    const bridge = createExampleBridge();
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const running = { set: vi.fn(), problems: [], stop: vi.fn() };
    let host: GameHost | undefined;
    let getReady = () => {};
    const load = async () => (_canvas: HTMLCanvasElement, given: GameHost) => {
      host = given;
      return new Promise<typeof running>((done) => (getReady = () => done(running)));
    };
    const view = render(GameDialog, {
      props: { game: new GameState(bridge), claude: () => AT_WORK, t, load },
    });
    await waitFor(() => expect(host?.calledOff()).toBe(false));

    view.unmount();
    getReady();

    expect(host?.calledOff()).toBe(true);
    await waitFor(() => expect(running.stop).toHaveBeenCalled());
    expect(running.set).not.toHaveBeenCalled();
  });

  it('says so when the game cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bridge = createExampleBridge();
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const load = () => Promise.reject(new Error('gone'));

    render(GameDialog, {
      props: { game: new GameState(bridge), claude: () => AT_WORK, t, load },
    });

    expect((await screen.findByRole('alert')).textContent).toBe(t('game.not_loaded'));
  });
});
