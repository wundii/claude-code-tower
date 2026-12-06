import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { AccountsState } from './accounts.svelte';

const FOLDER = '/home/beispiel/.claude-arbeit';

function bridgeWithFolder(folder: string | null = FOLDER): Bridge {
  return { ...createExampleBridge(), chooseFolder: async () => folder };
}

describe('AccountsState', () => {
  it('reads the accounts from the core, the main one first', async () => {
    const accounts = new AccountsState(createExampleBridge());

    await accounts.load();

    expect(accounts.list.map((account) => account.name)).toEqual(['main']);
    expect(accounts.list[0]!.main).toBe(true);
  });

  it('opens the dialog with the accounts and closes it again', async () => {
    const accounts = new AccountsState(createExampleBridge());

    await accounts.show();
    expect(accounts.shown).toBe(true);
    expect(accounts.list).toHaveLength(1);

    accounts.close();
    expect(accounts.shown).toBe(false);
  });

  it('adds the folder the user picks as an account with the given name', async () => {
    const onChanged = vi.fn();
    const accounts = new AccountsState(bridgeWithFolder(), onChanged);

    const added = await accounts.addFromDialog('arbeit');

    expect(added).toBe(true);
    expect(accounts.list.map((account) => account.name)).toEqual(['main', 'arbeit']);
    expect(accounts.list[1]!.folder).toBe(FOLDER);
    expect(accounts.error).toBeNull();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('adds nothing if the user cancels the folder dialog', async () => {
    const accounts = new AccountsState(bridgeWithFolder(null));

    const added = await accounts.addFromDialog('arbeit');

    expect(added).toBe(false);
    expect(accounts.list).toEqual([]);
    expect(accounts.error).toBeNull();
  });

  it('keeps why the core refused an account', async () => {
    const onChanged = vi.fn();
    const accounts = new AccountsState(bridgeWithFolder(), onChanged);

    const added = await accounts.addFromDialog('Main');

    expect(added).toBe(false);
    expect(accounts.error).toEqual({ kind: 'nameTaken' });
    expect(accounts.list.map((account) => account.name)).toEqual(['main']);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('forgets the last failure when the next change works', async () => {
    const accounts = new AccountsState(bridgeWithFolder());
    await accounts.addFromDialog(' ');
    expect(accounts.error).toEqual({ kind: 'blankName' });

    await accounts.addFromDialog('arbeit');

    expect(accounts.error).toBeNull();
  });

  it('removes an account', async () => {
    const accounts = new AccountsState(bridgeWithFolder());
    await accounts.addFromDialog('arbeit');

    await accounts.remove('arbeit');

    expect(accounts.list.map((account) => account.name)).toEqual(['main']);
  });

  it('does not remove an account a session runs on', async () => {
    const bridge = bridgeWithFolder();
    const accounts = new AccountsState(bridge);
    await accounts.addFromDialog('arbeit');
    await bridge.startFreshSession('/home/beispiel/Projekte/fb-dashboard', 'arbeit');

    await accounts.remove('arbeit');

    expect(accounts.error).toEqual({ kind: 'inUse' });
    expect(accounts.list).toHaveLength(2);
  });

  it('counts a failure the core does not explain as "could not be stored"', async () => {
    const failing: Bridge = {
      ...bridgeWithFolder(),
      addAccount: async () => {
        throw new Error('boom');
      },
    };
    const accounts = new AccountsState(failing);

    await accounts.addFromDialog('arbeit');

    expect(accounts.error?.kind).toBe('storage');
  });
});
