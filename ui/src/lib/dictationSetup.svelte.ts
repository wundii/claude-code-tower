// What dictation needs and has (spec 0022, E1 to E4), for the settings. The core checks,
// loads and stores; loading the speech model goes on while they are closed.
import type {
  Bridge,
  DictationSetup,
  Locale,
  ModelError,
  Release,
  SpeechModel,
  TextKey,
} from './bridge';
import { DictationKeyState } from './dictationKey.svelte';
import { DictationSendingState } from './dictationSending.svelte';
import type { Translate } from './i18n';

/** Something that went wrong while setting up. */
export type SetupProblem = ModelError | { kind: 'notStored' } | { kind: 'setup' };

/** How loading the speech model ended while the settings did not show it. */
export type OnLoadedUnseen = (problem: SetupProblem | null) => void;

export class DictationSetupState {
  /** The settings show dictation. */
  shown = $state(false);
  /** What the core found, or `null` until it answered. */
  setup = $state<DictationSetup | null>(null);
  /** The speech model that is being loaded, if one is. */
  loading = $state<SpeechModel | null>(null);
  /** How far it is loaded, in percent. */
  percent = $state(0);
  problem = $state<SetupProblem | null>(null);
  /** What the user holds while speaking. */
  readonly key: DictationKeyState;
  /** Whether a dictated text is sent at once. */
  readonly sending: DictationSendingState;

  readonly #bridge: Bridge;
  readonly #onLoadedUnseen: OnLoadedUnseen;

  constructor(
    bridge: Bridge,
    onLoadedUnseen: OnLoadedUnseen = () => {},
    key = new DictationKeyState(),
    sending = new DictationSendingState(),
  ) {
    this.key = key;
    this.sending = sending;
    this.#bridge = bridge;
    this.#onLoadedUnseen = onLoadedUnseen;

    bridge.onSpeechModelProgress((percent) => (this.percent = percent));
  }

  /** The settings show dictation: what is there now, without an old failure. */
  async show(): Promise<void> {
    this.problem = null;
    this.shown = true;
    await this.check();
  }

  close(): void {
    this.shown = false;
  }

  /** Asks the core again, e.g. after the user installed something. */
  async check(): Promise<void> {
    try {
      this.setup = await this.#bridge.loadDictationSetup();
    } catch {
      this.problem = { kind: 'setup' };
    }
  }

  /** Loads a model, one at a time. After that it is the chosen one. */
  async loadModel(model: SpeechModel): Promise<void> {
    if (this.loading !== null) return;

    this.percent = 0;
    this.loading = model;
    const problem = await this.#attempt(() => this.#bridge.loadSpeechModel(model));
    this.loading = null;
    // The user gave it up and knows.
    const told = problem?.kind === 'cancelled' ? null : problem;
    this.problem = told;

    if (!this.shown && problem?.kind !== 'cancelled') this.#onLoadedUnseen(told);
    await this.check();
  }

  async cancelModel(): Promise<void> {
    await this.#bridge.cancelSpeechModel();
  }

  async removeModel(model: SpeechModel): Promise<void> {
    this.problem = await this.#attempt(() => this.#bridge.removeSpeechModel(model));
    await this.check();
  }

  async chooseModel(model: SpeechModel): Promise<void> {
    await this.#set(() => this.#bridge.chooseSpeechModel(model));
  }

  async setRelease(release: Release): Promise<void> {
    await this.#set(() => this.#bridge.setDictationRelease(release));
  }

  async setLanguage(language: Locale): Promise<void> {
    await this.#set(() => this.#bridge.setDictationLanguage(language));
  }

  async #set(store: () => Promise<void>): Promise<void> {
    try {
      await store();
      this.problem = null;
    } catch {
      this.problem = { kind: 'notStored' };
    }
    await this.check();
  }

  async #attempt(action: () => Promise<void>): Promise<SetupProblem | null> {
    try {
      await action();
      return null;
    } catch (error) {
      // The core says why. Anything else is unexpected.
      const known = typeof error === 'object' && error !== null && 'kind' in error;
      return known ? (error as ModelError) : { kind: 'failed', reason: String(error) };
    }
  }
}

/** The wording of a problem. */
export function setupProblemText(t: Translate, problem: SetupProblem): string {
  switch (problem.kind) {
    case 'noLoader':
      return t('dictation.setup.error.no_loader');
    case 'damaged':
      return t('dictation.setup.error.damaged');
    case 'notStored':
      return t('dictation.setup.error.release');
    case 'setup':
      return t('dictation.setup.error.setup');
    case 'failed':
      return t('dictation.setup.error.model', { reason: problem.reason });
    default:
      return t('dictation.setup.error.model', { reason: problem.kind });
  }
}

/** What to know about a model before choosing it. */
export const MODEL_HINTS: Record<SpeechModel, TextKey> = {
  turboQ5: 'dictation.setup.model_hint.turbo_q5',
  turboQ8: 'dictation.setup.model_hint.turbo_q8',
};

/** The languages the user can speak, in the order of the choice. */
export const LANGUAGES: { language: Locale; label: TextKey }[] = [
  { language: 'de', label: 'dictation.setup.language.de' },
  { language: 'en', label: 'dictation.setup.language.en' },
];

/** How long after the last dictation the model leaves the memory, in the order of the choice. */
export const RELEASES: { release: Release; label: TextKey }[] = [
  { release: 'never', label: 'dictation.setup.release.never' },
  { release: 'oneMinute', label: 'dictation.setup.release.one_minute' },
  { release: 'tenMinutes', label: 'dictation.setup.release.ten_minutes' },
  { release: 'oneHour', label: 'dictation.setup.release.one_hour' },
];
