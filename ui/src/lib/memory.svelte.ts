// How much memory Tower uses, for the small number in the footer. The core measures it; the
// UI asks again from time to time.

import type { Bridge } from './bridge';

/** How often the number is read anew. */
const EVERY_MS = 5000;

export class MemoryState {
  /** In megabytes, or `null` if it is not known. */
  megabytes = $state<number | null>(null);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  async load(): Promise<void> {
    this.megabytes = await this.#bridge.loadMemory();
  }

  /** Reads the number now and then again and again. Returns how to stop that. */
  watch(): () => void {
    void this.load();
    const timer = setInterval(() => void this.load(), EVERY_MS);

    return () => clearInterval(timer);
  }
}
