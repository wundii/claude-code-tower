import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type DictationSetup } from './bridge';
import DictationSetupDialog from './DictationSetupDialog.svelte';
import { DictationSetupState } from './dictationSetup.svelte';
import { createTranslate } from './i18n';

async function show(found: Partial<DictationSetup> = {}) {
  const bridge = createExampleBridge();
  const usual = bridge.loadDictationSetup;
  bridge.loadDictationSetup = async () => ({ ...(await usual()), ...found });
  let progress: (percent: number) => void = () => {};
  bridge.onSpeechModelProgress = (listener) => (progress = listener);
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const state = new DictationSetupState(bridge);
  await state.show();

  render(DictationSetupDialog, { props: { state, t } });

  return { bridge, state, t, progress: (percent: number) => progress(percent) };
}

const Q5 = 'Whisper large-v3-turbo (q5_0)';
const Q8 = 'Whisper large-v3-turbo (q8_0)';

describe('DictationSetupDialog', () => {
  it('loads the model on request and then offers to delete it', async () => {
    const { t } = await show();

    await fireEvent.click(
      screen.getByRole('button', { name: t('dictation.setup.model_load_label', { name: Q5 }) }),
    );

    expect(
      await screen.findByRole('button', {
        name: t('dictation.setup.model_remove_label', { name: Q5 }),
      }),
    ).toBeTruthy();
    expect((screen.getByRole('radio', { name: Q5 }) as HTMLInputElement).checked).toBe(true);
  });

  it('lets the user choose among the models that are there', async () => {
    const { state } = await show();
    expect((screen.getByRole('radio', { name: Q8 }) as HTMLInputElement).disabled).toBe(true);
    await state.loadModel('turboQ5');
    await state.loadModel('turboQ8');

    await fireEvent.click(screen.getByRole('radio', { name: Q5 }));

    await waitFor(() =>
      expect(state.setup?.models.find((choice) => choice.chosen)?.model).toBe('turboQ5'),
    );
  });

  it('switches on that a dictated text is sent at once', async () => {
    const { state, t } = await show();
    const atOnce = screen.getByRole('switch', { name: t('dictation.setup.send_title') });
    expect((atOnce as HTMLInputElement).checked).toBe(false);

    await fireEvent.click(atOnce);

    expect(state.sending.atOnce).toBe(true);
  });

  it('shows how far the model is and lets the user give it up', async () => {
    const { bridge, progress, t } = await show();
    let giveUp: (error: unknown) => void = () => {};
    bridge.loadSpeechModel = () => new Promise((_, reject) => (giveUp = reject));
    bridge.cancelSpeechModel = async () => giveUp({ kind: 'cancelled' });

    await fireEvent.click(
      screen.getByRole('button', { name: t('dictation.setup.model_load_label', { name: Q5 }) }),
    );
    progress(42);
    expect(
      await screen.findByText(t('dictation.setup.model_loading', { percent: '42' })),
    ).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('dialog.cancel') }));

    expect(
      await screen.findByRole('button', {
        name: t('dictation.setup.model_load_label', { name: Q5 }),
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why the model did not arrive', async () => {
    const { bridge, t } = await show();
    bridge.loadSpeechModel = () => Promise.reject({ kind: 'damaged' });

    await fireEvent.click(
      screen.getByRole('button', { name: t('dictation.setup.model_load_label', { name: Q5 }) }),
    );

    expect((await screen.findByRole('alert')).textContent).toBe(t('dictation.setup.error.damaged'));
  });

  it('names the command for what is missing and copies it', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { t } = await show({ install: 'sudo apt install pipewire-bin' });

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.copy') }));

    expect(writeText).toHaveBeenCalledWith('sudo apt install pipewire-bin');
    expect(await screen.findByText(t('console.code.copied'))).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('says so when the system has no package for what is missing', async () => {
    const { t } = await show({ notOffered: ['whisper.cpp'] });

    const text = t('dictation.setup.not_offered', { packages: 'whisper.cpp' });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('console.code.copy') })).toBeNull();
  });

  it('keeps the language the user speaks and names its word that sends', async () => {
    const { state, t } = await show();
    const label = t('dictation.setup.language_title');
    const german = t('dictation.setup.language.de');

    await fireEvent.click(screen.getByRole('button', { name: `${label}: ${german}` }));
    await fireEvent.click(screen.getByRole('option', { name: t('dictation.setup.language.en') }));

    await waitFor(() => expect(state.setup?.language).toBe('en'));
    expect(screen.getByText(t('dictation.setup.send_hint', { word: 'send' }))).toBeTruthy();
  });

  it('keeps when the model leaves the memory', async () => {
    const { state, t } = await show();
    const label = t('dictation.setup.release_title');
    const never = t('dictation.setup.release.never');

    await fireEvent.click(screen.getByRole('button', { name: `${label}: ${never}` }));
    await fireEvent.click(
      screen.getByRole('option', { name: t('dictation.setup.release.ten_minutes') }),
    );

    await waitFor(() => expect(state.setup?.release).toBe('tenMinutes'));
  });

  it('says what the recognition runs on', async () => {
    const { t } = await show({ device: 'graphics' });

    expect(screen.getByText(t('dictation.setup.device.graphics'))).toBeTruthy();
  });

  it('mentions an NPU only if there is one to set up', async () => {
    const { state, t } = await show({ npuUnused: true });
    expect(screen.getByText(t('dictation.setup.npu_unused'))).toBeTruthy();

    state.setup = { ...state.setup!, npuUnused: false };

    await waitFor(() => expect(screen.queryByText(t('dictation.setup.npu_unused'))).toBeNull());
  });

  it('looks again when the user comes back to the window', async () => {
    const { bridge, state } = await show({ install: 'sudo apt install curl' });
    const ready = { ...state.setup!, install: null };
    bridge.loadDictationSetup = async () => ready;

    await fireEvent.focus(window);

    await waitFor(() => expect(screen.queryByText('sudo apt install curl')).toBeNull());
  });

  it('takes the next key that is pressed as the one to dictate with', async () => {
    const { state, t } = await show();
    const name = t('dictation.setup.key_change', { key: 'Strg+Leertaste' });
    const button = screen.getByRole('button', { name });

    await fireEvent.click(button);
    await fireEvent.keyDown(button, { key: 'Control', code: 'ControlLeft', ctrlKey: true });
    expect(button.textContent?.trim()).toBe(t('dictation.setup.key_press'));
    await fireEvent.keyDown(button, { key: 'd', code: 'KeyD', ctrlKey: true });

    expect(button.textContent?.trim()).toBe('Strg+D');
    await fireEvent.click(screen.getByRole('button', { name: t('dictation.setup.key_reset') }));
    expect(state.key.usual).toBe(true);
  });

  it('says why a key is refused and waits for another', async () => {
    const { t } = await show();
    const name = t('dictation.setup.key_change', { key: 'Strg+Leertaste' });
    const button = screen.getByRole('button', { name });

    await fireEvent.click(button);
    await fireEvent.keyDown(button, { key: 'd', code: 'KeyD' });

    expect(screen.getByRole('alert').textContent).toBe(t('dictation.setup.key_refused.plain'));
    expect(button.textContent?.trim()).toBe(t('dictation.setup.key_press'));
  });

  it('keeps the key with Escape, and the dialog open', async () => {
    const { state, t } = await show();
    const name = t('dictation.setup.key_change', { key: 'Strg+Leertaste' });
    const button = screen.getByRole('button', { name });

    await fireEvent.click(button);
    await fireEvent.keyDown(button, { key: 'Escape', code: 'Escape' });

    expect(button.textContent?.trim()).toBe('Strg+Leertaste');
    expect(state.shown).toBe(true);
  });

  it('closes with Escape', async () => {
    const { state } = await show();

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(state.shown).toBe(false);
  });
});

describe('loading the model while the dialog is closed', () => {
  it('tells how it ended', async () => {
    const bridge = createExampleBridge();
    const told = vi.fn();
    const state = new DictationSetupState(bridge, told);

    await state.loadModel('turboQ5');
    expect(told).toHaveBeenLastCalledWith(null);

    bridge.loadSpeechModel = () => Promise.reject({ kind: 'failed', reason: 'no net' });
    await state.loadModel('turboQ5');
    expect(told).toHaveBeenLastCalledWith({ kind: 'failed', reason: 'no net' });
  });

  it('is started only once', async () => {
    const bridge = createExampleBridge();
    const load = vi.spyOn(bridge, 'loadSpeechModel');
    const state = new DictationSetupState(bridge);

    await Promise.all([state.loadModel('turboQ5'), state.loadModel('turboQ5')]);

    expect(load).toHaveBeenCalledOnce();
  });
});
