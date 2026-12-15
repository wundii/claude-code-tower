// Whether there is a newer Tower (spec 0002, U1 to U4 and U7). The core asks GitHub once at the
// start, and again each time the user wants to know; the footer shows what it found.

import type { Bridge, UpdateState as Found } from './bridge';

export class UpdateState {
  /** What the last check that found something out says; `null` before there was one. */
  found = $state<Found | null>(null);
  /** The user asked and waits for the answer. The check at the start does not show. */
  asking = $state(false);

  readonly #bridge: Bridge;
  #checkedAtStart = false;
  /** The check that is under way, if there is one. */
  #running: Promise<Found | null> | null = null;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** The check at the start: asks the first time it is called, and says nothing if it fails. */
  async check(): Promise<void> {
    if (this.#checkedAtStart) return;
    this.#checkedAtStart = true;

    await this.#run();
  }

  /**
   * The user wants to know now. Returns what was found, `null` if nothing could be found out;
   * what was known before stays then.
   */
  async ask(): Promise<Found | null> {
    this.asking = true;
    const found = await this.#run();
    this.asking = false;

    return found;
  }

  /** One check at a time: whoever asks during one gets its answer. */
  #run(): Promise<Found | null> {
    this.#running ??= this.#fetch().finally(() => (this.#running = null));

    return this.#running;
  }

  async #fetch(): Promise<Found | null> {
    try {
      const found = await this.#bridge.checkForUpdate();
      if (found !== null) this.found = found;

      return found;
    } catch {
      return null;
    }
  }
}
