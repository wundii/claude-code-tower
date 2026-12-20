import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type SessionDetails } from './bridge';
import { createTranslate } from './i18n';
import SessionDetailsBar from './SessionDetailsBar.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

const unknown: SessionDetails = {
  model: null,
  permissionMode: null,
  contextTokens: null,
  contextWindow: null,
  costMilliUsd: null,
};

function show(details: Partial<SessionDetails>) {
  return render(SessionDetailsBar, {
    props: { details: { ...unknown, ...details }, locale: shell.locale, t },
  });
}

describe('SessionDetailsBar', () => {
  it('names the model', () => {
    show({ model: 'claude-fable-5-2' });

    expect(screen.getByText('Fable 5.2')).toBeTruthy();
  });

  it('says how full the context is', () => {
    show({ contextTokens: 50_000, contextWindow: 200_000 });

    expect(screen.getByText(t('console.details.context', { percent: '25' }))).toBeTruthy();
  });

  it('opens what fills the context on a click, if it can', async () => {
    const onContext = vi.fn();
    render(SessionDetailsBar, {
      props: {
        details: { ...unknown, contextTokens: 50_000, contextWindow: 200_000 },
        locale: shell.locale,
        t,
        onContext,
      },
    });

    await fireEvent.click(screen.getByRole('button', { name: /25/ }));

    expect(onContext).toHaveBeenCalledOnce();
  });

  it('warns when the context is nearly full', () => {
    show({ contextTokens: 170_000, contextWindow: 200_000 });

    const context = screen.getByText(t('console.details.context', { percent: '85' }));
    expect(context.classList.contains('high')).toBe(true);
  });

  it('offers to compact a context that is nearly full, and only then', async () => {
    const sent: string[] = [];
    const { rerender } = render(SessionDetailsBar, {
      props: {
        details: { ...unknown, contextTokens: 170_000, contextWindow: 200_000 },
        locale: shell.locale,
        t,
        onCommand: (command: string) => sent.push(command),
      },
    });

    await fireEvent.click(screen.getByLabelText(t('console.details.compact_label')));
    await rerender({ details: { ...unknown, contextTokens: 50_000, contextWindow: 200_000 } });

    expect(sent).toEqual(['/compact']);
    expect(screen.queryByLabelText(t('console.details.compact_label'))).toBeNull();
  });

  it('counts the tokens as long as the size of the context is not known', () => {
    show({ contextTokens: 50_000 });

    expect(screen.getByText(/^Kontext 50.+Tokens$/)).toBeTruthy();
  });

  it('says what the session has cost, in dollars', () => {
    show({ costMilliUsd: 1840 });

    expect(screen.getByLabelText(/^Kosten 1,84.\$$/).textContent?.trim()).toMatch(/^1,84.\$$/);
  });

  it('opens the choice of models with a command to the session', async () => {
    const sent: string[] = [];
    render(SessionDetailsBar, {
      props: {
        details: { ...unknown, model: 'claude-fable-5-2' },
        locale: shell.locale,
        t,
        onCommand: (command: string) => sent.push(command),
      },
    });

    await fireEvent.click(screen.getByLabelText(t('console.details.model_menu')));

    expect(sent).toEqual(['/model']);
  });

  it('offers the models in a menu and changes to the one that is picked', async () => {
    const sent: string[] = [];
    render(SessionDetailsBar, {
      props: {
        details: { ...unknown, model: 'claude-fable-5-2' },
        locale: shell.locale,
        t,
        models: ['fable', 'opus'],
        onCommand: (command: string) => sent.push(command),
      },
    });

    await fireEvent.click(screen.getByLabelText(t('console.details.model_menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Opus' }));

    expect(sent).toEqual(['/model opus']);
  });

  it('changes the effort with a command to the session', async () => {
    const sent: string[] = [];
    render(SessionDetailsBar, {
      props: {
        details: unknown,
        locale: shell.locale,
        t,
        efforts: ['low', 'high'],
        onCommand: (command: string) => sent.push(command),
      },
    });

    await fireEvent.click(screen.getByLabelText(t('console.details.effort_menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'high' }));

    expect(sent).toEqual(['/effort high']);
  });

  it('offers the choice of models also while the model is not known', () => {
    show({});

    expect(screen.getByLabelText(t('console.details.model_menu')).textContent?.trim()).toBe(
      t('console.details.model_unknown'),
    );
  });
});

describe('SessionDetailsBar, permission mode', () => {
  function showWithModes(details: Partial<SessionDetails>) {
    const picked: string[] = [];
    render(SessionDetailsBar, {
      props: {
        details: { ...unknown, ...details },
        locale: shell.locale,
        t,
        modes: shell.permissionModes,
        onMode: (mode: string) => picked.push(mode),
      },
    });

    return picked;
  }

  it('names the permission mode of the session in the language of the user', () => {
    showWithModes({ permissionMode: 'acceptEdits' });

    expect(screen.getByLabelText(t('console.details.mode_menu')).textContent?.trim()).toBe(
      t('console.mode.accept_edits'),
    );
  });

  it('offers the modes also while the mode of the session is not known', async () => {
    showWithModes({});
    const chip = screen.getByLabelText(t('console.details.mode_menu'));

    expect(chip.textContent?.trim()).toBe(t('console.details.mode_unknown'));
    await fireEvent.click(chip);

    const offered = screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());
    expect(offered).toEqual([
      t('console.mode.default'),
      t('console.mode.accept_edits'),
      t('console.mode.plan'),
      t('console.mode.auto'),
    ]);
  });

  it('changes to the mode the user picks from the menu', async () => {
    const picked = showWithModes({ permissionMode: 'default' });

    await fireEvent.click(screen.getByLabelText(t('console.details.mode_menu')));
    await fireEvent.click(screen.getByRole('menuitem', { name: t('console.mode.plan') }));

    expect(picked).toEqual(['plan']);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('does not offer to do without asking altogether', async () => {
    showWithModes({ permissionMode: 'default' });

    await fireEvent.click(screen.getByLabelText(t('console.details.mode_menu')));

    expect(screen.queryByRole('menuitem', { name: t('console.mode.dont_ask') })).toBeNull();
    expect(
      screen.queryByRole('menuitem', { name: t('console.mode.bypass_permissions') }),
    ).toBeNull();
  });

  it('only names the mode where there is none to change to', () => {
    show({ permissionMode: 'bypassPermissions' });

    expect(screen.getByText(t('console.mode.bypass_permissions'))).toBeTruthy();
    expect(screen.queryByLabelText(t('console.details.mode_menu'))).toBeNull();
  });
});
