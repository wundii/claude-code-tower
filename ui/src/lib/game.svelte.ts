// Whether the game is shown (spec 0050), and the way of its state to the core.
import type { Bridge } from './bridge';

export class GameState {
  shown = $state(false);

  readonly #bridge: Pick<Bridge, 'loadGameState' | 'keepGameState'>;
  readonly #onNotKept: () => void;
  /** The state that waits until the one before is written, or `null`. */
  #waiting: string | null = null;
  #writing: Promise<void> | null = null;
  /** The user was told that nothing can be kept. Once for each time the game is opened. */
  #told = false;

  /** `onNotKept` is called when the state cannot be written. */
  constructor(
    bridge: Pick<Bridge, 'loadGameState' | 'keepGameState'>,
    onNotKept: () => void = () => {},
  ) {
    this.#bridge = bridge;
    this.#onNotKept = onNotKept;
  }

  open(): void {
    this.#told = false;
    this.shown = true;
  }

  close(): void {
    this.shown = false;
  }

  /** What the user reached before. What is still being written is waited for. */
  async load(): Promise<string | null> {
    await this.#writing;
    return this.#bridge.loadGameState();
  }

  /** Keeps the state. One is written after the other, so that an old one never comes last. */
  keep(state: string): void {
    this.#waiting = state;
    this.#writing ??= this.#write().finally(() => (this.#writing = null));
  }

  async #write(): Promise<void> {
    while (this.#waiting !== null) {
      const state = this.#waiting;
      this.#waiting = null;
      try {
        await this.#bridge.keepGameState(state);
      } catch {
        if (!this.#told) this.#onNotKept();
        this.#told = true;
      }
    }
  }
}
