import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import { ProjectsState } from './projects.svelte';
import { SessionsState } from './sessions.svelte';
import SidebarRail from './SidebarRail.svelte';
import { resetsAt } from './usageTime';

async function shown() {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const projects = new ProjectsState(bridge, () => {});
  await projects.load();
  const sessions = new SessionsState(bridge);
  await sessions.load();
  const accounts = await bridge.loadUsage();
  render(SidebarRail, {
    props: {
      projects,
      sessions,
      accounts,
      locale: shell.locale,
      t,
    },
  });

  return { projects, sessions, t, accounts, locale: shell.locale };
}

describe('SidebarRail', () => {
  it('stands for each project with two letters', async () => {
    await shown();

    expect(screen.getByLabelText('claude-code-tower').textContent?.trim()).toBe('CC');
    expect(screen.getByLabelText('fb-dashboard').textContent?.trim()).toBe('FD');
  });

  it('filters by name in a panel beside it, and takes what is picked there', async () => {
    const { sessions, t } = await shown();
    const button = screen.getByRole('button', { name: t('sidebar.filter.label') });

    await fireEvent.click(button);
    const panel = within(screen.getByRole('dialog', { name: t('sidebar.filter.label') }));
    await fireEvent.input(panel.getByRole('searchbox'), { target: { value: 'räum' } });
    expect(screen.queryByLabelText('claude-code-tower')).toBeNull();
    expect(screen.getByLabelText('fb-dashboard')).toBeTruthy();

    await fireEvent.click(panel.getByRole('button', { name: 'Räum die Abhängigkeiten auf' }));
    await waitFor(() => expect(sessions.selected?.title).toBe('Räum die Abhängigkeiten auf'));
    expect(screen.getByLabelText('claude-code-tower')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('selects the session of a dot, with its project', async () => {
    const { projects, sessions } = await shown();

    await fireEvent.click(screen.getByLabelText('Richte das Linting ein'));

    expect(sessions.selected?.title).toBe('Richte das Linting ein');
    expect(projects.selectedPath).toBe(sessions.selected?.projectPath);
  });

  it('shows the overview of the project whose badge is clicked', async () => {
    const { projects, sessions } = await shown();
    await fireEvent.click(screen.getByLabelText('Richte das Linting ein'));

    await fireEvent.click(screen.getByLabelText('claude-code-tower'));

    expect(sessions.selected).toBeNull();
    expect(projects.selectedPath).toBe('/home/beispiel/Projekte/claude-code-tower');
    expect(screen.getByLabelText('claude-code-tower').getAttribute('aria-current')).toBe('true');
  });

  it('shows the state of a session by the class of its dot', async () => {
    await shown();

    expect(screen.getByLabelText('Richte das Linting ein').classList.contains('needsYou')).toBe(
      true,
    );
  });

  it('shows the limits as rings, says when they reset and warns when one is close', async () => {
    const { t, accounts, locale } = await shown();
    const usage = accounts[0]!;

    const fiveHour = screen.getByLabelText(
      t('usage.spoken', {
        limit: t('usage.five_hour'),
        percent: '86',
        when: resetsAt(usage.fiveHour!, locale),
      }),
    );
    const week = screen.getByLabelText(
      t('usage.spoken', {
        limit: t('usage.seven_day'),
        percent: '41',
        when: resetsAt(usage.sevenDay!, locale),
      }),
    );
    expect(fiveHour.getAttribute('title')).toBe(
      `${t('usage.five_hour')}: ${t('usage.resets', { when: resetsAt(usage.fiveHour!, locale) })}`,
    );

    expect(fiveHour.classList.contains('high')).toBe(true);
    expect(week.classList.contains('high')).toBe(false);
  });

  it('asks for the values of an account with a click on its rings or its name', async () => {
    const bridge = createExampleBridge();
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const asked: string[] = [];
    render(SidebarRail, {
      props: {
        projects: new ProjectsState(bridge, () => {}),
        sessions: new SessionsState(bridge),
        accounts: await bridge.loadUsage(),
        locale: 'de',
        refreshing: ['main'],
        onRefresh: (account: string) => asked.push(account),
        t,
      },
    });
    const name = screen.getByRole('button', { name: t('usage.refresh', { account: 'main' }) });

    await fireEvent.click(name);
    await fireEvent.click(screen.getAllByRole('meter')[0]!);

    expect(asked).toEqual(['main', 'main']);
    expect(name.getAttribute('aria-busy')).toBe('true');
    expect(name.closest('.account')!.classList.contains('refreshing')).toBe(true);
  });

  it('shows a pinned session first in its project, with a pin', async () => {
    await shown();

    const pinned = screen.getByLabelText('Schreib Tests für die Projektliste');
    const first = pinned.closest('.project')!.querySelector('.session');

    expect(first).toBe(pinned);
    expect(pinned.querySelector('.pin')).not.toBeNull();
    expect(
      screen.getByLabelText('Welche Befehle hat das Makefile?').querySelector('.pin'),
    ).toBeNull();
  });

  it('shows the dot of a muted session subdued', async () => {
    await shown();

    expect(screen.getByLabelText('Räum die Abhängigkeiten auf').classList.contains('muted')).toBe(
      true,
    );
    expect(screen.getByLabelText('Richte das Linting ein').classList.contains('muted')).toBe(false);
  });
});
