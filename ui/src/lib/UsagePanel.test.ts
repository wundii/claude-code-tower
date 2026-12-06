import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type AccountUsage } from './bridge';
import { createTranslate } from './i18n';
import UsagePanel from './UsagePanel.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

function show(accounts: AccountUsage[]) {
  return render(UsagePanel, { props: { accounts, locale: shell.locale, t } });
}

const main: AccountUsage = {
  account: 'main',
  fiveHour: { usedPercent: 86, resetsAtSeconds: 1796580000 },
  sevenDay: { usedPercent: 41, resetsAtSeconds: 1796893200 },
};

describe('UsagePanel', () => {
  it('shows both limits of an account with how much is used', () => {
    show([main]);

    const meters = screen.getAllByRole('meter');
    expect(meters.map((meter) => meter.getAttribute('aria-valuenow'))).toEqual(['86', '41']);
    expect(screen.getByText('86 %')).toBeTruthy();
    expect(screen.getByText(t('usage.seven_day'))).toBeTruthy();
  });

  it('marks a limit that is close', () => {
    show([main]);

    const high = screen.getAllByRole('meter').map((meter) => meter.classList.contains('high'));
    expect(high).toEqual([true, false]);
  });

  it('leaves out a limit nothing is known about', () => {
    show([{ ...main, fiveHour: null }]);

    expect(screen.getAllByRole('meter')).toHaveLength(1);
    expect(screen.queryByText(t('usage.five_hour'))).toBeNull();
  });

  it('says when a limit starts anew', () => {
    show([{ ...main, sevenDay: null }]);

    const meter = screen.getByRole('meter');
    expect(meter.querySelector('.resets')?.textContent).toMatch(/^neu ab .+\d\d:\d\d$/);
  });

  it('says that nothing is known yet', () => {
    show([]);

    expect(screen.getByText(t('usage.empty'))).toBeTruthy();
  });

  it('asks for the values of an account with a click on its button', async () => {
    const onRefresh = vi.fn();
    render(UsagePanel, { props: { accounts: [main], locale: shell.locale, t, onRefresh } });

    await fireEvent.click(screen.getByRole('button', { name: 'Verbrauch von main aktualisieren' }));

    expect(onRefresh.mock.calls).toEqual([['main']]);
  });

  it('asks for the values of an account with a click on one of its bars', async () => {
    const onRefresh = vi.fn();
    render(UsagePanel, { props: { accounts: [main], locale: shell.locale, t, onRefresh } });

    await fireEvent.click(screen.getAllByRole('meter')[1]!);

    expect(onRefresh.mock.calls).toEqual([['main']]);
  });

  it('shows which account is being asked for', () => {
    const work = { ...main, account: 'arbeit' };
    render(UsagePanel, {
      props: { accounts: [main, work], locale: shell.locale, t, refreshing: ['arbeit'] },
    });

    const busy = screen.getAllByRole('button').map((button) => button.getAttribute('aria-busy'));
    expect(busy).toEqual(['false', 'true']);
    const marked = [...document.querySelectorAll('.account')].map((block) =>
      block.classList.contains('refreshing'),
    );
    expect(marked).toEqual([false, true]);
  });

  it('keeps the time a limit starts anew while its account is asked for', () => {
    render(UsagePanel, {
      props: { accounts: [main], locale: shell.locale, t, refreshing: ['main'] },
    });

    expect(document.querySelectorAll('.resets')).toHaveLength(2);
  });

  it('offers to ask for the values when nothing is known yet', async () => {
    const onRefreshAll = vi.fn();
    render(UsagePanel, { props: { accounts: [], locale: shell.locale, t, onRefreshAll } });

    await fireEvent.click(screen.getByRole('button', { name: t('usage.empty') }));

    expect(onRefreshAll).toHaveBeenCalledOnce();
  });
});
