import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import AccountsDialog from './AccountsDialog.svelte';
import { AccountsState } from './accounts.svelte';
import { createExampleBridge } from './bridge';
import type { Bridge } from './bridge';
import { createTranslate } from './i18n';

const FOLDER = '/home/beispiel/.claude-arbeit';

async function show() {
  const bridge: Bridge = { ...createExampleBridge(), chooseFolder: async () => FOLDER };
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const accounts = new AccountsState(bridge);
  await accounts.show();

  render(AccountsDialog, { props: { accounts, t } });

  return { accounts, bridge, t };
}

async function add(t: ReturnType<typeof createTranslate>, name: string) {
  const input = screen.getByLabelText(t('accounts.name')) as HTMLInputElement;
  await fireEvent.input(input, { target: { value: name } });
  await fireEvent.submit(input.closest('form')!);
}

describe('AccountsDialog', () => {
  it('lists the accounts with their folders', async () => {
    const { t } = await show();

    expect(screen.getByRole('dialog', { name: t('accounts.title') })).toBeTruthy();
    expect(screen.getByText('main')).toBeTruthy();
    expect(screen.getByText('/home/beispiel/.claude')).toBeTruthy();
  });

  it('does not offer to remove the main account', async () => {
    const { t } = await show();

    expect(screen.queryByLabelText(t('accounts.remove', { name: 'main' }))).toBeNull();
  });

  it('adds an account with the name typed and the folder picked, and empties the name', async () => {
    const { t } = await show();

    await add(t, 'arbeit');

    expect(await screen.findByText('arbeit')).toBeTruthy();
    expect(screen.getByText(FOLDER)).toBeTruthy();
    const input = screen.getByLabelText(t('accounts.name')) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('says why an account could not be added and keeps the name', async () => {
    const { t } = await show();

    await add(t, 'main');

    expect((await screen.findByRole('alert')).textContent).toBe(t('accounts.error.name_taken'));
    expect((screen.getByLabelText(t('accounts.name')) as HTMLInputElement).value).toBe('main');
  });

  it('removes an account', async () => {
    const { t } = await show();
    await add(t, 'arbeit');

    await fireEvent.click(await screen.findByLabelText(t('accounts.remove', { name: 'arbeit' })));

    await waitFor(() => expect(screen.queryByText('arbeit')).toBeNull());
  });

  it('says so if sessions still run on the account', async () => {
    const { bridge, t } = await show();
    await add(t, 'arbeit');
    const remove = await screen.findByLabelText(t('accounts.remove', { name: 'arbeit' }));
    await bridge.startFreshSession('/home/beispiel/Projekte/fb-dashboard', 'arbeit');

    await fireEvent.click(remove);

    expect((await screen.findByRole('alert')).textContent).toBe(t('accounts.error.in_use'));
    expect(screen.getByText('arbeit')).toBeTruthy();
  });

  it('closes on Escape and on its close button', async () => {
    const { accounts, t } = await show();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(accounts.shown).toBe(false);

    await accounts.show();
    await fireEvent.click(screen.getByLabelText(t('dialog.close')));
    expect(accounts.shown).toBe(false);
  });
});
