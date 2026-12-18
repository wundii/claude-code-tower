import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import NewSessionDialog from './NewSessionDialog.svelte';
import { createExampleBridge } from './bridge';
import type { Project } from './bridge';
import { EXAMPLE_PROJECT_WITH_SESSIONS } from './bridge/example';
import { createTranslate } from './i18n';
import { NewSessionState } from './newSession.svelte';

const withSessions: Project = {
  path: EXAMPLE_PROJECT_WITH_SESSIONS,
  name: 'claude-code-tower',
  folderMissing: false,
  branch: null,
  stashes: 0,
};
const withoutSessions: Project = {
  path: '/elsewhere',
  name: 'elsewhere',
  folderMissing: false,
  branch: null,
  stashes: 0,
};

async function show() {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const onChoose = vi.fn();
  const dialog = new NewSessionState(bridge, onChoose);

  render(NewSessionDialog, { props: { dialog, t, locale: shell.locale } });

  return { dialog, t, onChoose };
}

describe('NewSessionDialog', () => {
  it('shows nothing while it is closed', async () => {
    await show();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  // The third earlier session of the example is open in Tower, so it is not offered.
  it('offers a fresh start and the earlier sessions, the most recent first', async () => {
    const { dialog, t } = await show();

    await dialog.open(withSessions);

    expect(await screen.findByText(t('sessions.new.fresh.title'))).toBeTruthy();
    const titles = screen
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.title')?.textContent);
    expect(titles).toEqual(['Projekte in der Seitenleiste', 'Icon-Varianten zeichnen']);
  });

  it('names the project in its title', async () => {
    const { dialog, t } = await show();

    await dialog.open(withSessions);

    const title = t('sessions.new.title', { name: 'claude-code-tower' });
    expect(await screen.findByRole('dialog', { name: title })).toBeTruthy();
  });

  it('marks a session that runs outside and does not let it be picked', async () => {
    const { dialog, t } = await show();
    await dialog.open(withSessions);

    const badge = await screen.findByText(t('sessions.new.running_outside'));

    expect((badge.closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('says so if the project has no earlier sessions', async () => {
    const { dialog, t } = await show();

    await dialog.open(withoutSessions);

    expect(await screen.findByText(t('sessions.new.resume.empty'))).toBeTruthy();
  });

  it('reports a fresh start and closes', async () => {
    const { dialog, t, onChoose } = await show();
    await dialog.open(withSessions);

    await fireEvent.click(await screen.findByText(t('sessions.new.fresh.title')));

    expect(onChoose).toHaveBeenCalledWith({ kind: 'fresh', project: withSessions, model: 'fable' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('starts fresh with the model picked above', async () => {
    const { dialog, t, onChoose } = await show();
    await dialog.open(withSessions);

    await fireEvent.click(
      await screen.findByRole('button', {
        name: `${t('sessions.new.model.pick')}: Fable`,
      }),
    );
    await fireEvent.click(screen.getByRole('option', { name: 'Opus' }));
    await fireEvent.click(screen.getByText(t('sessions.new.fresh.title')));

    expect(onChoose).toHaveBeenCalledWith({ kind: 'fresh', project: withSessions, model: 'opus' });
  });

  it('starts fresh with the name typed first, with Enter', async () => {
    const { dialog, t, onChoose } = await show();
    await dialog.open(withSessions);
    const field = await screen.findByRole('textbox', { name: t('sessions.new.name.field') });
    expect(document.activeElement).toBe(field);

    await fireEvent.input(field, { target: { value: '  Release vorbereiten ' } });
    await fireEvent.keyDown(field, { key: 'Enter' });

    expect(onChoose).toHaveBeenCalledWith({
      kind: 'fresh',
      project: withSessions,
      model: 'fable',
      name: 'Release vorbereiten',
    });
  });

  it('reports the session that was picked', async () => {
    const { dialog, onChoose } = await show();
    await dialog.open(withSessions);

    await fireEvent.click(await screen.findByText('Projekte in der Seitenleiste'));

    expect(onChoose).toHaveBeenCalledOnce();
    expect(onChoose.mock.calls[0]![0].session.title).toBe('Projekte in der Seitenleiste');
  });

  it('closes on Escape and by its button', async () => {
    const { dialog, t } = await show();

    await dialog.open(withSessions);
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await dialog.open(withSessions);
    await fireEvent.click(await screen.findByLabelText(t('dialog.close')));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
