// Whether the plugins of Claude Code are up to date (spec 0020). The core checks once, at
// the start; the start page shows what it found.

import type { Bridge, PluginCheck } from './bridge';

export class PluginUpdatesState {
  /** What the check found: `null` while it runs, if there are no plugins, or if it failed. */
  found = $state<PluginCheck | null>(null);
  /** The check is running. */
  checking = $state(false);

  readonly #bridge: Bridge;
  #asked = false;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** How many plugins have an update. */
  get updates(): number {
    return (this.found?.plugins ?? []).filter((plugin) => plugin.state.kind === 'available').length;
  }

  /** Checks, the first time it is called. A check that fails leaves nothing to show. */
  async check(): Promise<void> {
    if (this.#asked) return;
    this.#asked = true;

    this.checking = true;
    try {
      this.found = await this.#bridge.checkPluginUpdates();
    } catch {
      // Nothing is known then, and nothing is shown.
    } finally {
      this.checking = false;
    }
  }
}
