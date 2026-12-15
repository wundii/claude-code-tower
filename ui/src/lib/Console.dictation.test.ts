// Dictation inside the console: the key, the button, and where the text goes (spec 0022).
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Console from './Console.svelte';
import { createExampleBridge } from './bridge';
import { EXAMPLE_DICTATED } from './bridge/example';
import { DictationState } from './dictation.svelte';
import { shortcutOf } from './dictationKey.svelte';
import { createTranslate } from './i18n';
import { SessionsState } from './sessions.svelte';
import { TerminalsState } from './terminals.svelte';
import { fakeScreens } from './terminals.testing';

const SESSION = 'beispiel-1';
const OTHER = 'beispiel-2';
const KEY = { key: ' ', code: 'Space', ctrlKey: true };

async function show(aside = false) {
  const bridge = createExampleBridge();
  const shell = await bridge.loadAppShell();
  const t = createTranslate(shell.texts);
  const sessions = new SessionsState(bridge, () => {});
  await sessions.load();
  await sessions.select(SESSION);
  const terminals = new TerminalsState(bridge, fakeScreens().create);
  const dictation = new DictationState(
    bridge,
    () => {},
    () => {},
  );
  const started = vi.spyOn(bridge, 'startDictation');
  const { rerender } = render(Console, {
    props: { sessions, terminals, t, locale: shell.locale, dictation, aside },
  });

  return { sessions, dictation, started, t, rerender };
}

function field(t: ReturnType<typeof createTranslate>): HTMLTextAreaElement {
  return screen.getByLabelText(t('console.composer.placeholder')) as HTMLTextAreaElement;
}

describe('dictation in the console', () => {
  it('records as long as Ctrl+Space is held and puts the text at the caret', async () => {
    const { sessions, t } = await show();
    sessions.draft = 'Moment. Danke';
    await waitFor(() => expect(field(t).value).toBe('Moment. Danke'));
    field(t).focus();
    field(t).setSelectionRange(8, 8);

    await fireEvent.keyDown(field(t), KEY);
    expect(await screen.findByText(t('dictation.listening'))).toBeTruthy();
    await fireEvent.keyUp(field(t), { key: 'Control', code: 'ControlLeft' });

    await waitFor(() => expect(sessions.draft).toBe(`Moment. ${EXAMPLE_DICTATED} Danke`));
  });

  it('sends the whole message at once if the user wants that', async () => {
    const { sessions, dictation, t } = await show();
    dictation.sending.toggle();
    sessions.draft = 'Moment.';
    await waitFor(() => expect(field(t).value).toBe('Moment.'));
    field(t).setSelectionRange(7, 7);

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyUp(field(t), KEY);

    expect(await screen.findByText(`Moment. ${EXAMPLE_DICTATED}`)).toBeTruthy();
    expect(sessions.draft).toBe('');
  });

  it('does not send for a session that is no longer shown', async () => {
    const { sessions, dictation, t } = await show();
    const sent = vi.spyOn(sessions, 'send');
    dictation.sending.toggle();

    await fireEvent.keyDown(field(t), KEY);
    await sessions.select(OTHER);
    await fireEvent.keyUp(window, KEY);
    await waitFor(() => expect(dictation.phase).toBe('ready'));
    await sessions.select(SESSION);

    expect(sessions.draft).toBe(EXAMPLE_DICTATED);
    expect(sent).not.toHaveBeenCalled();
  });

  it('listens to the key the user chose, and no longer to the usual one', async () => {
    const { dictation, started, t } = await show();
    const f8 = { key: 'F8', code: 'F8' };
    dictation.key.choose(shortcutOf(new KeyboardEvent('keydown', f8))!);

    await fireEvent.keyDown(field(t), KEY);
    expect(started).not.toHaveBeenCalled();

    await fireEvent.keyDown(field(t), f8);
    expect(dictation.recording).toBe(true);
    await fireEvent.keyUp(field(t), f8);
    expect(dictation.recording).toBe(false);
  });

  it('takes a held key for one press', async () => {
    const { started, t } = await show();

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyDown(field(t), { ...KEY, repeat: true });

    expect(started).toHaveBeenCalledTimes(1);
  });

  it('leaves a plain blank to the field', async () => {
    const { started, t } = await show();

    const typed = await fireEvent.keyDown(field(t), { key: ' ', code: 'Space' });

    expect(typed).toBe(true);
    expect(started).not.toHaveBeenCalled();
  });

  it('records as long as the button is held', async () => {
    const { sessions, t } = await show();
    const button = screen.getByRole('button', {
      name: t('dictation.start', { key: 'Strg+Leertaste' }),
    });

    await fireEvent.pointerDown(button, { button: 0 });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await fireEvent.pointerUp(button);

    await waitFor(() => expect(sessions.draft).toBe(EXAMPLE_DICTATED));
  });

  it('records with the blank alone when the button has the focus', async () => {
    const { sessions, t } = await show();
    const button = screen.getByRole('button', {
      name: t('dictation.start', { key: 'Strg+Leertaste' }),
    });

    await fireEvent.keyDown(button, { key: ' ', code: 'Space' });
    await fireEvent.keyUp(button, { key: ' ', code: 'Space' });

    await waitFor(() => expect(sessions.draft).toBe(EXAMPLE_DICTATED));
  });

  it('gives the dictation up with Escape and leaves the message as it is', async () => {
    const { sessions, dictation, t } = await show();
    sessions.draft = 'bleibt';

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyDown(field(t), { key: 'Escape' });
    await waitFor(() => expect(dictation.phase).toBe('ready'));
    await fireEvent.keyUp(field(t), KEY);

    expect(sessions.draft).toBe('bleibt');
  });

  it('ends the recording when the window loses the focus', async () => {
    const { sessions, t } = await show();

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.blur(window);

    await waitFor(() => expect(sessions.draft).toBe(EXAMPLE_DICTATED));
  });

  it('puts the text into the session the user spoke for, not the one shown now', async () => {
    const { sessions, t } = await show();
    sessions.draft = 'Hier.';

    await fireEvent.keyDown(field(t), KEY);
    await sessions.select(OTHER);
    await fireEvent.keyUp(window, KEY);
    await waitFor(() => expect(screen.queryByText(t('dictation.listening'))).toBeNull());

    expect(sessions.draft).toBe('');
    await sessions.select(SESSION);
    await waitFor(() => expect(sessions.draft).toBe(`Hier. ${EXAMPLE_DICTATED}`));
  });

  it('closes the microphone when another view takes the place of the conversation', async () => {
    const { dictation, rerender, t } = await show();

    await fireEvent.keyDown(field(t), KEY);
    expect(dictation.recording).toBe(true);
    await rerender({ aside: true });

    expect(dictation.recording).toBe(false);
  });

  it('has no microphone while another view of the session is shown', async () => {
    const { started, t } = await show(true);

    await fireEvent.keyDown(document.body, KEY);

    expect(
      screen.queryByRole('button', { name: t('dictation.start', { key: 'Strg+Leertaste' }) }),
    ).toBeNull();
    expect(started).not.toHaveBeenCalled();
  });
});
