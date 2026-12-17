import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Dictated } from './bridge';
import {
  DictationState,
  dictationErrorText,
  HINT_MS,
  SEND_DELAY_MS,
  spaced,
  withoutSendWord,
} from './dictation.svelte';
import { createTranslate } from './i18n';

const SESSION = 'beispiel-1';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function setUp() {
  const bridge = createExampleBridge();
  const events = { listening: () => {}, level: (_: number) => {}, full: () => {} };
  bridge.onDictationListening = (listener) => (events.listening = listener);
  bridge.onDictationLevel = (listener) => (events.level = listener);
  bridge.onDictationFull = (listener) => (events.full = listener);
  const onError = vi.fn();
  const unseen = vi.fn();
  const chime = vi.fn();
  const dictation = new DictationState(bridge, onError, unseen, undefined, undefined, chime);
  const take = vi.fn();
  dictation.take = take;

  return { bridge, events, onError, unseen, take, dictation, chime };
}

describe('dictation', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('says that it listens only once the microphone gives sound', () => {
    const { dictation, events } = setUp();

    dictation.press(SESSION);
    expect(dictation.phase).toBe('opening');

    events.listening();
    events.level(0.4);
    expect(dictation.phase).toBe('listening');
    expect(dictation.level).toBe(0.4);
  });

  it('sounds a tone when it listens and another one when the recording ends', async () => {
    const { dictation, events, chime } = setUp();

    dictation.press(SESSION);
    expect(chime.mock.calls).toEqual([['wake']]);
    events.listening();
    expect(chime).toHaveBeenLastCalledWith('start');
    await dictation.release(true);

    expect(chime.mock.calls).toEqual([['wake'], ['start'], ['end']]);
  });

  it('sounds no tone for a recording that never listened', async () => {
    const { dictation, chime } = setUp();

    dictation.press(SESSION);
    await dictation.release(true);

    expect(chime.mock.calls).toEqual([['wake']]);
  });

  it('hands over what was understood, with the session the user spoke for', async () => {
    const { dictation, bridge, take } = setUp();
    const stopped = vi.spyOn(bridge, 'stopDictation');
    stopped.mockResolvedValue({ kind: 'text', text: 'Ja.', sendWord: 'senden' });

    dictation.press(SESSION);
    vi.advanceTimersByTime(2000);
    expect(dictation.seconds).toBe(2);
    await dictation.release();

    expect(stopped).toHaveBeenCalledWith(2000);
    expect(take).toHaveBeenCalledWith('Ja.', SESSION, false, null);
    expect(dictation.phase).toBe('ready');
  });

  it('keeps the text also while no console is shown', async () => {
    const { dictation, unseen } = setUp();
    dictation.take = null;

    dictation.press(SESSION);
    await dictation.release();

    expect(unseen).toHaveBeenCalledWith(expect.any(String), SESSION, false, null);
  });

  it.each([
    ['tooShort', 'dictation.hold'],
    ['nothing', 'dictation.nothing'],
  ] as const)('tells for a moment that the result is %s', async (kind, hint) => {
    const { dictation, bridge, take } = setUp();
    vi.spyOn(bridge, 'stopDictation').mockResolvedValue({ kind });

    dictation.press(SESSION);
    await dictation.release();

    expect(dictation.hint).toBe(hint);
    expect(take).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HINT_MS);
    expect(dictation.hint).toBeNull();
  });

  it('starts nothing new while speech is being recognized', async () => {
    const { dictation, bridge } = setUp();
    const started = vi.spyOn(bridge, 'startDictation');
    const answer = deferred<Dictated>();
    vi.spyOn(bridge, 'stopDictation').mockReturnValue(answer.promise);

    dictation.press(SESSION);
    const released = dictation.release();
    expect(dictation.phase).toBe('recognizing');
    dictation.press(SESSION);
    answer.resolve({ kind: 'nothing' });
    await released;

    expect(started).toHaveBeenCalledTimes(1);
  });

  it('throws the text of a cancelled recognition away', async () => {
    const { dictation, bridge, take } = setUp();
    const cancelled = vi.spyOn(bridge, 'cancelDictation');
    const answer = deferred<Dictated>();
    vi.spyOn(bridge, 'stopDictation').mockReturnValue(answer.promise);

    dictation.press(SESSION);
    const released = dictation.release();
    await dictation.cancel();
    answer.resolve({ kind: 'text', text: 'zu spät', sendWord: 'senden' });
    await released;

    expect(cancelled).toHaveBeenCalled();
    expect(take).not.toHaveBeenCalled();
    expect(dictation.phase).toBe('ready');
  });

  it('waits for the microphone to open before it closes it', async () => {
    const { dictation, bridge } = setUp();
    const opening = deferred<void>();
    vi.spyOn(bridge, 'startDictation').mockReturnValue(opening.promise);
    const stopped = vi.spyOn(bridge, 'stopDictation');

    dictation.press(SESSION);
    const released = dictation.release();
    await Promise.resolve();
    expect(stopped).not.toHaveBeenCalled();

    opening.resolve();
    await released;
    expect(stopped).toHaveBeenCalled();
  });

  it('tells why the microphone did not open, once', async () => {
    const { dictation, bridge, onError } = setUp();
    const stopped = vi.spyOn(bridge, 'stopDictation');
    vi.spyOn(bridge, 'startDictation').mockRejectedValue({ kind: 'noRecorder' });

    dictation.press(SESSION);
    await dictation.release();

    expect(onError).toHaveBeenCalledExactlyOnceWith({ kind: 'noRecorder' });
    expect(stopped).not.toHaveBeenCalled();
    expect(dictation.phase).toBe('ready');
  });

  it('is ready again after a recognition that failed', async () => {
    const { dictation, bridge, onError } = setUp();
    vi.spyOn(bridge, 'stopDictation').mockRejectedValue({ kind: 'noSignal' });

    dictation.press(SESSION);
    await dictation.release();

    expect(onError).toHaveBeenCalledWith({ kind: 'noSignal' });
    expect(dictation.phase).toBe('ready');
  });

  it('ends a recording that is as long as it can get', async () => {
    const { dictation, events, take } = setUp();

    dictation.press(SESSION);
    events.full();

    await vi.waitFor(() => expect(take).toHaveBeenCalledTimes(1));
    await dictation.release();
    expect(take).toHaveBeenCalledTimes(1);
  });
});

describe('sending at once', () => {
  function setUpSending() {
    const shown = setUp();
    shown.dictation.sending.toggle();

    return shown;
  }

  it('sends what was said once the key is let go', async () => {
    const { dictation, take } = setUpSending();

    dictation.press(SESSION);
    await dictation.release(true);

    expect(take).toHaveBeenCalledWith(expect.any(String), SESSION, true, null);
  });

  it('does not send what the user did not end', async () => {
    const { dictation, take } = setUpSending();

    dictation.press(SESSION);
    await dictation.release();

    expect(take).toHaveBeenCalledWith(expect.any(String), SESSION, false, null);
  });

  it('does not send a message the user wrote on meanwhile', async () => {
    const { dictation, bridge, take } = setUpSending();
    const answer = deferred<Dictated>();
    vi.spyOn(bridge, 'stopDictation').mockReturnValue(answer.promise);

    dictation.press(SESSION);
    const released = dictation.release(true);
    dictation.messageChanged();
    answer.resolve({ kind: 'text', text: 'Ja.', sendWord: 'senden' });
    await released;

    expect(take).toHaveBeenCalledWith('Ja.', SESSION, false, null);
  });

  it('sends a message that was changed before the key was let go', async () => {
    const { dictation, take } = setUpSending();

    dictation.press(SESSION);
    dictation.messageChanged();
    await dictation.release(true);

    expect(take).toHaveBeenCalledWith(expect.any(String), SESSION, true, null);
  });
});

describe('the word that sends', () => {
  function setUpSaying(text: string) {
    const shown = setUp();
    vi.spyOn(shown.bridge, 'stopDictation').mockResolvedValue({
      kind: 'text',
      text,
      sendWord: 'senden',
    });

    return shown;
  }

  it.each([
    ['Mach einen Commit. Senden.', 'Mach einen Commit.'],
    ['Mach einen Commit, senden!', 'Mach einen Commit'],
    ['Geht das? Senden?', 'Geht das?'],
    ['Ja senden', 'Ja'],
    ['Senden.', ''],
    ['Bitte absenden.', null],
    ['Senden ist kaputt.', null],
    ['Ja.', null],
  ])('in %j leaves %j', (text, expected) => {
    expect(withoutSendWord(text, 'senden')).toBe(expected);
  });

  it('hands over the text with and without the word', async () => {
    const { dictation, take } = setUpSaying('Ja, senden.');

    dictation.press(SESSION);
    await dictation.release(true);

    expect(take).toHaveBeenCalledWith('Ja, senden.', SESSION, false, 'Ja');
  });

  it('does not count when the user did not end the recording', async () => {
    const { dictation, take } = setUpSaying('Ja, senden.');

    dictation.press(SESSION);
    await dictation.release();

    expect(take).toHaveBeenCalledWith('Ja, senden.', SESSION, false, null);
  });

  it('does not send a message the user wrote on meanwhile', async () => {
    const { dictation, take } = setUpSaying('Ja, senden.');

    dictation.press(SESSION);
    const released = dictation.release(true);
    dictation.messageChanged();
    await released;

    expect(take).toHaveBeenCalledWith('Ja, senden.', SESSION, false, null);
  });

  it('is part of the text when every dictation is sent', async () => {
    const { dictation, take } = setUpSaying('Der Knopf heißt Senden.');
    dictation.sending.toggle();

    dictation.press(SESSION);
    await dictation.release(true);

    expect(take).toHaveBeenCalledWith('Der Knopf heißt Senden.', SESSION, true, null);
  });
});

describe('a message that goes out in a moment', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is sent once the time to stop it is over', () => {
    const { dictation } = setUp();
    const send = vi.fn();

    dictation.sendSoon(send);
    vi.advanceTimersByTime(SEND_DELAY_MS - 1);
    expect(dictation.soon).toBe(true);
    expect(send).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(dictation.soon).toBe(false);
  });

  it('stays when it is held back or the user speaks on', () => {
    const { dictation } = setUp();
    const send = vi.fn();

    dictation.sendSoon(send);
    dictation.holdBack();
    dictation.sendSoon(send);
    dictation.press(SESSION);
    vi.advanceTimersByTime(SEND_DELAY_MS);

    expect(send).not.toHaveBeenCalled();
    expect(dictation.soon).toBe(false);
  });
});

describe('the blanks around a dictated text', () => {
  it.each([
    ['', '', 'Ja'],
    ['Nimm', '', ' Ja'],
    ['Nimm ', 'dann', 'Ja '],
    ['Nimm\n', '\nEnde', 'Ja'],
    ['Nimm', '.', ' Ja'],
  ])('between %j and %j', (before, after, expected) => {
    expect(spaced('Ja', before, after)).toBe(expected);
  });
});

describe('the wording of what went wrong', () => {
  it('names what is missing, and is silent where there is nothing to tell', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
    const problem = (error: object) => ({
      kind: 'notRecognized',
      problems: [
        { engine: 'whisper', error },
        { engine: 'npu', error: { kind: 'notInstalled' } },
      ],
    });

    expect(dictationErrorText(t, { kind: 'busy' })).toBeNull();
    expect(dictationErrorText(t, { kind: 'notSetUp' })).toBeNull();
    expect(dictationErrorText(t, { kind: 'noSignal' })).toBe(t('dictation.error.no_signal'));
    expect(dictationErrorText(t, problem({ kind: 'modelMissing' }))).toBe(
      t('dictation.error.model_missing'),
    );
    expect(dictationErrorText(t, problem({ kind: 'notInstalled' }))).toBe(
      t('dictation.error.not_installed'),
    );
    expect(dictationErrorText(t, problem({ kind: 'failed', reason: 'weg' }))).toContain('weg');
  });
});
