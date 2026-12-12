// The usage of more than one account: one block or ring pair per account, with its name.
import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type AccountUsage, type Bridge } from './bridge';
import { createTranslate } from './i18n';
import { ProjectsState } from './projects.svelte';
import { SessionsState } from './sessions.svelte';
import SidebarRail from './SidebarRail.svelte';
import UsagePanel from './UsagePanel.svelte';
import { UsageState } from './usage.svelte';

function usageOf(account: string, usedPercent: number): AccountUsage {
  return {
    account,
    fiveHour: { usedPercent, resetsAtSeconds: 1796580000 },
    sevenDay: { usedPercent: usedPercent + 1, resetsAtSeconds: 1796893200 },
  };
}

const both = [usageOf('main', 30), usageOf('arbeit', 70)];

describe('the usage of several accounts', () => {
  it('is one block per account in the panel, under the name of the account', async () => {
    const shell = await createExampleBridge().loadAppShell();
    const t = createTranslate(shell.texts);

    render(UsagePanel, { props: { accounts: both, locale: shell.locale, t } });

    const names = [...document.querySelectorAll('.account .name')].map((name) => name.textContent);
    expect(names).toEqual(['main', 'arbeit']);
    const used = screen.getAllByRole('meter').map((meter) => meter.getAttribute('aria-valuenow'));
    expect(used).toEqual(['30', '31', '70', '71']);
  });

  it('is one pair of rings per account in the rail, under the name of the account', async () => {
    const bridge = createExampleBridge();
    const shell = await bridge.loadAppShell();
    const t = createTranslate(shell.texts);
    const projects = new ProjectsState(bridge, () => {});
    const sessions = new SessionsState(bridge);

    render(SidebarRail, { props: { projects, sessions, accounts: both, locale: 'de', t } });

    const work = screen.getByRole('group', { name: 'arbeit' });
    expect(within(work).getByText('arbeit')).toBeTruthy();
    const used = within(work)
      .getAllByRole('meter')
      .map((meter) => meter.getAttribute('aria-valuenow'));
    expect(used).toEqual(['70', '71']);
    expect(within(screen.getByRole('group', { name: 'main' })).getAllByRole('meter')).toHaveLength(
      2,
    );
  });

  it('keeps the order of the core when an account reports anew', async () => {
    let listener: (usage: AccountUsage) => void = () => {};
    const bridge: Bridge = {
      ...createExampleBridge(),
      loadUsage: async () => both,
      onUsageChanged: (added) => (listener = added),
    };
    const usage = new UsageState(bridge);
    await usage.load();

    listener(usageOf('main', 55));
    listener(usageOf('zweiter', 5));

    expect(usage.accounts.map((entry) => entry.account)).toEqual(['main', 'arbeit', 'zweiter']);
    expect(usage.accounts[0]!.fiveHour?.usedPercent).toBe(55);
  });
});
