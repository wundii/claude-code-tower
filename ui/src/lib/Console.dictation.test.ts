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
  const stopped = vi.spyOn(bridge, 'stopDictation');
  const { rerender } = render(Console, {
    props: { sessions, terminals, t, locale: shell.locale, dictation, aside },
  });

  return { sessions, dictation, started, stopped, t, rerender };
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

  it('sends what is already written when only the word for it is said', async () => {
    const { sessions, stopped, t } = await show();
    stopped.mockResolvedValue({ kind: 'text', text: 'Senden.', sendWord: 'senden' });
    sessions.draft = 'Schon geschrieben.';
    await waitFor(() => expect(field(t).value).toBe('Schon geschrieben.'));
    field(t).select();

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyUp(field(t), KEY);

    await screen.findByText(t('dictation.sending'));
    expect(sessions.draft).toBe('Schon geschrieben.');
    await waitFor(() => expect(sessions.draft).toBe(''), { timeout: 4000 });
    expect(await screen.findByText('Schon geschrieben.')).toBeTruthy();
  });

  /** Says a message that ends with the word that sends, and waits until it is about to go. */
  async function saySending() {
    const shown = await show();
    const { sessions, stopped, t } = shown;
    const sent = vi.spyOn(sessions, 'send');
    stopped.mockResolvedValue({ kind: 'text', text: 'Danke, senden.', sendWord: 'senden' });
    sessions.draft = 'Gut.';
    await waitFor(() => expect(field(t).value).toBe('Gut.'));
    field(t).setSelectionRange(4, 4);

    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyUp(field(t), KEY);
    await screen.findByText(t('dictation.sending'));
    expect(sessions.draft).toBe('Gut. Danke, senden.');

    return { ...shown, sent };
  }

  it('sends without the word after a moment', async () => {
    const { sent } = await saySending();

    expect(sent).not.toHaveBeenCalled();
    await waitFor(() => expect(sent).toHaveBeenCalledWith('Gut. Danke'), { timeout: 4000 });
  });

  it('sends without the word right away on Enter, and only once', async () => {
    const { sent, dictation, t } = await saySending();

    await fireEvent.keyDown(field(t), { key: 'Enter' });

    expect(sent).toHaveBeenCalledExactlyOnceWith('Gut. Danke');
    expect(dictation.soon).toBe(false);
  });

  it('keeps the whole sentence when Escape stops it', async () => {
    const { sessions, sent, dictation, t } = await saySending();

    await fireEvent.keyDown(field(t), { key: 'Escape' });

    expect(dictation.soon).toBe(false);
    expect(sessions.draft).toBe('Gut. Danke, senden.');
    // Enter now sends what stands there.
    await fireEvent.keyDown(field(t), { key: 'Enter' });
    expect(sent).toHaveBeenCalledExactlyOnceWith('Gut. Danke, senden.');
  });

  it('stops when the user writes on or goes to another session', async () => {
    const { sessions, dictation, t } = await saySending();
    await fireEvent.input(field(t), { target: { value: 'Gut. Danke, senden. Und' } });
    await waitFor(() => expect(dictation.soon).toBe(false));

    sessions.draft = 'Gut.';
    await fireEvent.keyDown(field(t), KEY);
    await fireEvent.keyUp(field(t), KEY);
    await waitFor(() => expect(dictation.soon).toBe(true));
    await sessions.select(OTHER);
    await waitFor(() => expect(dictation.soon).toBe(false));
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

  it('lets the wave run only once the microphone listens', async () => {
    const { started, t } = await show();
    // The microphone takes its time to open and gives no sound yet.
    started.mockReturnValue(new Promise(() => {}));

    await fireEvent.keyDown(field(t), KEY);
    expect(await screen.findByText(t('dictation.opening'))).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(document.querySelector('.wave.opening')).not.toBeNull();
    expect(document.querySelectorAll('.wave .lines i')).toHaveLength(0);
  });

  it('shows the recording at the foot of the field, with what the keys do', async () => {
    const { stopped, t } = await show();
    let done!: () => void;
    stopped.mockImplementation(
      () => new Promise((resolve) => (done = () => resolve({ kind: 'nothing' }))),
    );

    await fireEvent.keyDown(field(t), KEY);
    expect(await screen.findByText(t('dictation.listening'))).toBeTruthy();
    expect(screen.getByText(t('dictation.let_go'), { exact: false })).toBeTruthy();
    expect(document.querySelector('.card.dictating')).not.toBeNull();

    await fireEvent.keyUp(field(t), KEY);
    expect(await screen.findByText(t('dictation.recognizing'))).toBeTruthy();
    expect(screen.getByText(t('dictation.stops'), { exact: false })).toBeTruthy();
    expect(document.querySelector('.card.dictating')).toBeNull();

    done();
    expect(await screen.findByText(t('dictation.nothing'))).toBeTruthy();
    expect(screen.getByText(t('dictation.nothing_hint'))).toBeTruthy();
    expect(document.querySelector('.wave.missed')).not.toBeNull();
  });
});
