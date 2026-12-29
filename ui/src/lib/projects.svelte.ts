// The projects as the UI shows them: the list from the core and which one is selected. The core decides everything; after each change the list is read from it again.

import type { Bridge, Project, ProjectError } from './bridge';

function isProjectError(value: unknown): value is ProjectError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

/** How long the changes of sessions are gathered before the projects are read again. */
export const PROJECTS_PAUSE_MS = 1000;

export class ProjectsState {
  /** All projects, in the order the core keeps them. */
  list = $state<Project[]>([]);
  /** The path of the selected project, or `null` if none is selected. */
  selectedPath = $state<string | null>(null);

  /** The projects are read again when this is over. */
  #soon: ReturnType<typeof setTimeout> | undefined;

  readonly #bridge: Bridge;
  readonly #reportError: (error: ProjectError) => void;

  /** `reportError` is told why a change failed, so it can be shown to the user. */
  constructor(bridge: Bridge, reportError: (error: ProjectError) => void) {
    this.#bridge = bridge;
    this.#reportError = reportError;

    // Claude may have changed the branch of a project while it worked.
    bridge.onSessionChanged(() => this.#loadSoon());
  }

  /** Sessions change several times a second while Claude works; one reading serves them all. */
  #loadSoon(): void {
    if (this.#soon !== undefined) return;

    this.#soon = setTimeout(() => {
      this.#soon = undefined;
      void this.load();
    }, PROJECTS_PAUSE_MS);
  }

  /** Reads the projects from the core. */
  async load(): Promise<void> {
    const list = await this.#bridge.listProjects();
    // Mostly nothing changed, and then nothing is drawn anew.
    if (JSON.stringify(list) !== JSON.stringify(this.list)) this.list = list;

    const selectedIsGone = !this.list.some((project) => project.path === this.selectedPath);
    if (selectedIsGone) {
      this.selectedPath = null;
    }
  }

  /** Lets the user pick a folder and makes it a project. An existing project is selected. */
  async addFromDialog(): Promise<void> {
    const folder = await this.#bridge.chooseFolder();
    if (folder === null) return;

    await this.#change(async () => {
      const project = await this.#bridge.addProject(folder);
      this.selectedPath = project.path;
    });
  }

  /** Puts the project at `position` in the list, counted from 0 (spec 0017, Z4). */
  async move(path: string, position: number): Promise<void> {
    await this.#change(() => this.#bridge.moveProject(path, position));
  }

  async remove(path: string): Promise<void> {
    await this.#change(() => this.#bridge.removeProject(path));
  }

  /** Opens the folder of a project in the program the desktop has for folders. */
  async openFolder(path: string): Promise<boolean> {
    // `#` and `?` would end the path of the address, so each part is written escaped.
    const address = `file://${path.split('/').map(encodeURIComponent).join('/')}`;
    return this.#bridge.openLink(address);
  }

  /** Opens a terminal of the desktop in the folder of a project. */
  async openTerminal(path: string): Promise<boolean> {
    return this.#bridge.openProjectTerminal(path);
  }

  select(path: string): void {
    this.selectedPath = path;
  }

  async #change(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      // The core says why. Anything else is unexpected and counts as "could not be stored".
      this.#reportError(isProjectError(error) ? error : { kind: 'storage', reason: String(error) });
    }

    await this.load();
  }
}
