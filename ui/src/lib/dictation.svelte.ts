// Dictation (spec 0022): the user holds a key or the button and speaks; what the core
// understood goes into the message. This module holds how far a dictation is, for the display.
import type { Bridge, DictationError, EngineProblem, TextKey } from './bridge';
import { DictationKeyState } from './dictationKey.svelte';
import { DictationSendingState } from './dictationSending.svelte';
import type { Translate } from './i18n';

/** `opening`: the microphone is open but gives no sound yet, e.g. a headset that wakes up. */
export type DictationPhase = 'ready' | 'opening' | 'listening' | 'recognizing';

/** How long a short hint stays, e.g. that nothing was understood. */
export const HINT_MS = 2500;

/**
 * Puts the dictated text into the message of the session the user spoke for. With `send` the
 * message goes out right after, if that session is still the one shown.
 */
export type TakeText = (text: string, sessionId: string, send: boolean) => void;

interface Run {
  sessionId: string;
  pressedAt: number;
  /** Whether the microphone opened. */
  opened: Promise<boolean>;
  /** The user changed the message since the key was let go. */
  written: boolean;
}

export class DictationState {
  phase = $state<DictationPhase>('ready');
  /** How loud the microphone is, from 0 to 1. */
  level = $state(0);
  /** How long the user has been speaking. */
  seconds = $state(0);
  /** Something to tell at the button for a moment. */
  hint = $state<TextKey | null>(null);
  /** Where the text goes while a console is shown. */
  take: TakeText | null = null;
  /** What the user holds while speaking. */
  readonly key: DictationKeyState;
  /** Whether the message goes out together with the dictated text. */
  readonly sending: DictationSendingState;

  readonly #bridge: Bridge;
  readonly #onError: (error: unknown) => void;
  readonly #takeUnseen: TakeText;
  #run: Run | null = null;
  #clock: ReturnType<typeof setInterval> | undefined;
  #hinting: ReturnType<typeof setTimeout> | undefined;

  /** `takeUnseen` gets a text while no console is there to take it. */
  constructor(
    bridge: Bridge,
    onError: (error: unknown) => void,
    takeUnseen: TakeText,
    key = new DictationKeyState(),
    sending = new DictationSendingState(),
  ) {
    this.key = key;
    this.sending = sending;
    this.#bridge = bridge;
    this.#onError = onError;
    this.#takeUnseen = takeUnseen;

    bridge.onDictationListening(() => {
      if (this.phase === 'opening') this.phase = 'listening';
    });
    bridge.onDictationLevel((level) => (this.level = level));
    // The recording is as long as it can get.
    bridge.onDictationFull(() => void this.release());
  }

  /** Whether the user holds the key or the button. */
  get recording(): boolean {
    return this.phase === 'opening' || this.phase === 'listening';
  }

  /** The key or the button goes down. */
  press(sessionId: string): void {
    if (this.phase !== 'ready') return;

    this.#showHint(null);
    this.phase = 'opening';
    this.level = 0;
    this.seconds = 0;
    this.#clock = setInterval(() => (this.seconds += 1), 1000);

    const opened = this.#bridge.startDictation().then(
      () => true,
      (error: unknown) => {
        this.#end();
        this.#onError(error);
        return false;
      },
    );
    this.#run = { sessionId, pressedAt: performance.now(), opened, written: false };
  }

  /** The message was changed. While speech is recognized, it is then not sent at once. */
  messageChanged(): void {
    if (this.#run !== null && this.phase === 'recognizing') this.#run.written = true;
  }

  /**
   * The recording ends: what was said becomes text. `letGo` says that the user let go of the
   * key or the button. Only then may the text be sent at once: a recording that something
   * else ended may stop in the middle of a sentence.
   */
  async release(letGo = false): Promise<void> {
    const run = this.#run;
    if (run === null || !this.recording) return;

    const held = Math.round(performance.now() - run.pressedAt);
    this.phase = 'recognizing';
    clearInterval(this.#clock);
    if (!(await run.opened)) return;

    try {
      const dictated = await this.#bridge.stopDictation(held);
      // Given up meanwhile; another dictation may be under way.
      if (this.#run !== run) return;

      this.#end();
      if (dictated.kind === 'text') {
        const send = this.sending.atOnce && letGo && !run.written;
        (this.take ?? this.#takeUnseen)(dictated.text, run.sessionId, send);
      }
      if (dictated.kind === 'nothing') this.#showHint('dictation.nothing');
      if (dictated.kind === 'tooShort') this.#showHint('dictation.hold');
    } catch (error) {
      if (this.#run !== run) return;

      this.#end();
      this.#onError(error);
    }
  }

  /** Gives up the recording or the recognition. The message stays as it is. */
  async cancel(): Promise<void> {
    const run = this.#run;
    if (run === null) return;

    this.#run = null;
    clearInterval(this.#clock);
    // Only once the microphone is open can it be closed. Until then no new one is opened.
    await run.opened;
    await this.#bridge.cancelDictation();
    this.phase = 'ready';
  }

  #end(): void {
    this.#run = null;
    clearInterval(this.#clock);
    this.phase = 'ready';
  }

  #showHint(hint: TextKey | null): void {
    clearTimeout(this.#hinting);
    this.hint = hint;
    if (hint !== null) this.#hinting = setTimeout(() => (this.hint = null), HINT_MS);
  }
}

/**
 * The dictated text with the blanks it needs where it goes in: none at the edge of a line,
 * none before a punctuation mark.
 */
export function spaced(text: string, before: string, after: string): string {
  const front = before === '' || /\s$/.test(before) ? '' : ' ';
  const back = after === '' || /^[\s.,;:!?)]/.test(after) ? '' : ' ';

  return front + text + back;
}

/** The wording for a dictation that did not work, or `null` if there is nothing to tell. */
export function dictationErrorText(t: Translate, error: unknown): string | null {
  const failure = error as DictationError;

  switch (failure.kind) {
    case 'busy':
    case 'notRecording':
      return null;
    case 'notSetUp':
      // The dialog that sets dictation up says it instead.
      return null;
    case 'noRecorder':
      return t('dictation.error.no_recorder');
    case 'recorderFailed':
      return t('dictation.error.recorder', { reason: failure.reason });
    case 'noSignal':
      return t('dictation.error.no_signal');
    case 'notRecognized':
      return problemText(t, failure.problems[0]);
    default:
      return t('dictation.error.failed', { reason: String(error) });
  }
}

/** The first engine is the one most systems use, so its trouble is the one to tell. */
function problemText(t: Translate, problem: EngineProblem | undefined): string {
  switch (problem?.error.kind) {
    case 'modelMissing':
      return t('dictation.error.model_missing');
    case 'failed':
      return t('dictation.error.failed', { reason: problem.error.reason });
    default:
      return t('dictation.error.not_installed');
  }
}
