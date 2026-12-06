// The file the user is looking at. Its text comes from the core; Tower only shows files.

import type { Bridge, FileView } from './bridge';

export class FileViewState {
  /** The path that was asked for, or `null` if no file is shown. */
  path = $state<string | null>(null);
  /** The project folder the file was asked for in, where relative paths start. */
  projectPath = $state<string | null>(null);
  /** What there is to see: `undefined` while it is on its way. */
  view = $state<FileView | undefined>(undefined);

  readonly #bridge: Bridge;
  readonly #reportError: (reason: string) => void;

  /** `reportError` is told why the editor could not be started. */
  constructor(bridge: Bridge, reportError: (reason: string) => void = () => {}) {
    this.#bridge = bridge;
    this.#reportError = reportError;
  }

  /** Shows the file. A relative path is taken from the project folder. */
  async open(path: string, projectPath: string | null): Promise<void> {
    this.path = path;
    this.projectPath = projectPath;
    this.view = undefined;

    const view = await this.#bridge.loadFile(path, projectPath);
    // The user may have closed the view or opened another file in the meantime.
    if (this.path !== path) return;

    this.view = view;
  }

  /** Opens a file in the user's editor. If that fails, the reason is reported. */
  async openInEditor(path: string, projectPath: string | null): Promise<void> {
    try {
      await this.#bridge.openInEditor(path, projectPath);
    } catch (error) {
      const reason = (error as { reason?: string }).reason ?? '';
      this.#reportError(reason);
    }
  }

  close(): void {
    this.path = null;
  }
}
