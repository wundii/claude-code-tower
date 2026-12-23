// The tools that hang in the hooks of Claude Code (spec 0046). The core reads them, asks each
// for its version and its source for the newest one; the settings show what it found.

import type { Bridge, HookSourceError, HookTool, TextKey } from './bridge';

export class HookToolsState {
  /** The tools by name. Empty until they are read and if there are no hooks. */
  list = $state<HookTool[]>([]);
  /** The core is reading them. */
  reading = $state(false);
  /** Why the repository of a tool could not be kept, at that tool. */
  problem = $state<{ tool: string; text: TextKey } | null>(null);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** Reads the tools anew: the hooks may have changed since the last look. */
  async show(): Promise<void> {
    this.reading = true;
    try {
      this.list = await this.#bridge.hookTools();
    } catch {
      // Nothing is known then, and nothing is shown.
      this.list = [];
    } finally {
      this.reading = false;
    }
  }

  /** Opens a page of a source in the browser. */
  open(address: string): void {
    void this.#bridge.openLink(address);
  }

  /**
   * Names the repository at GitHub a tool comes from and reads the tools anew, so its newest
   * version is there. An empty text forgets the repository.
   */
  async setRepository(tool: string, repository: string): Promise<void> {
    try {
      await this.#bridge.setHookToolRepository(tool, repository);
    } catch (error) {
      const notOne = (error as HookSourceError).kind === 'notARepository';
      this.problem = {
        tool,
        text: notOne ? 'hooks.error.not_a_repository' : 'hooks.error.storage',
      };
      return;
    }
    this.problem = null;
    await this.show();
  }
}
