// The stashes of one project as the dialog shows them: the list, which one is selected and
// what it contains. All of it comes from the core.

import type { Bridge, Project, Stash, StashContent } from './bridge';

export class StashesState {
  /** The project whose stashes are shown, or `null` if the dialog is closed. */
  // Raw, so that it stays the very object that was handed in and can be compared with it.
  project = $state.raw<Project | null>(null);
  list = $state<Stash[]>([]);
  /** `false` while the list is on its way. */
  loaded = $state(false);
  selectedIndex = $state<number | null>(null);
  /** What the selected stash contains: `undefined` while it is on its way, `null` if gone. */
  content = $state<StashContent | null | undefined>(undefined);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** Shows the stashes of the project, with the newest selected. */
  async open(project: Project): Promise<void> {
    this.project = project;
    this.list = [];
    this.loaded = false;
    this.selectedIndex = null;
    this.content = undefined;

    const list = await this.#bridge.listStashes(project.path);
    // The user may have closed the dialog or opened another project's in the meantime.
    if (this.project !== project) return;

    this.list = list;
    this.loaded = true;
    const newest = list.at(0);
    if (newest) await this.select(newest.index);
  }

  async select(index: number): Promise<void> {
    const project = this.project;
    if (project === null) return;

    this.selectedIndex = index;
    this.content = undefined;

    const content = await this.#bridge.loadStash(project.path, index);
    if (this.project !== project || this.selectedIndex !== index) return;

    this.content = content;
  }

  close(): void {
    this.project = null;
  }
}
