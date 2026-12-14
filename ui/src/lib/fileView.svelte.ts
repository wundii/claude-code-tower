// The file the user is looking at. Its text or picture comes from the core; Tower only shows
// files.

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

  /** The file last asked for, so an answer that comes too late is dropped. */
  #asked: string | null = null;

  /**
   * Shows the file. A relative path is taken from the project folder. While no file is
   * shown, the view only comes up once the file is there, so it slides in with what it shows.
   */
  async open(path: string, projectPath: string | null): Promise<void> {
    const opening = this.path === null;
    // Leafing through the pictures of a folder keeps the shown one until the next is there.
    const leafing = this.view?.kind === 'image' && this.view.siblings.includes(path);
    this.#asked = path;
    if (!opening) {
      this.path = path;
      this.projectPath = projectPath;
      if (!leafing) this.view = undefined;
    }

    const view = await this.#bridge.loadFile(path, projectPath);
    // The user may have closed the view or opened another file in the meantime.
    if (this.#asked !== path || (!opening && this.path !== path)) return;

    this.path = path;
    this.projectPath = projectPath;
    this.view = view;
  }

  /**
   * A picture the shown document names, as a URL the UI can draw. `null` if there is none
   * to show. A relative path is taken from the folder the document lies in.
   */
  async loadImage(source: string): Promise<string | null> {
    const document = this.view?.kind === 'text' ? this.view.path : null;

    return this.#bridge.loadFileImage(source, document);
  }

  /** A picture by its whole path, as a URL the UI can draw. `null` if it cannot be shown. */
  async loadPicture(path: string): Promise<string | null> {
    return this.#bridge.loadFileImage(path, null);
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
    this.#asked = null;
  }
}
