// The search in the project of a session as its dialog shows it (spec 0028, SD to SI): by the
// name of a file, or for a text in the files. The core does the searching. What was typed and
// picked is kept for each session until Tower is closed.

import type { Bridge, FoundFile, FoundFiles, FoundLine, FoundLines } from './bridge';
import { FileViewState } from './fileView.svelte';
import type { SessionFilesState } from './sessionFiles.svelte';

/** How long the search in the files waits after a key, in milliseconds. */
export const TEXT_SEARCH_DELAY = 250;

/** What is searched for: a file by its name, or a text in the files. */
export type SearchBy = 'name' | 'text';

/** A file or a line that was found. */
export interface ProjectHit {
  /** The file, from the project folder on. */
  path: string;
  /** The line in it, or `null` if the file itself is the hit. */
  line: number | null;
}

/** What the dialog of a session had in it when it was closed. */
interface Kept {
  by: SearchBy;
  text: string;
  picked: Record<SearchBy, ProjectHit | null>;
}

const NOTHING_KEPT: Kept = { by: 'name', text: '', picked: { name: null, text: null } };

function isSame(one: ProjectHit, other: ProjectHit | null): boolean {
  return one.path === other?.path && one.line === other.line;
}

export class ProjectSearchState {
  /** The dialog is open. */
  shown = $state(false);
  by = $state<SearchBy>('name');
  /** What the user typed. */
  text = $state('');
  files = $state.raw<FoundFiles | null>(null);
  lines = $state.raw<FoundLines | null>(null);
  /** An answer of the core is on its way. */
  searching = $state(false);
  /** The last search failed. */
  failed = $state(false);
  /** The file of the picked hit. */
  readonly preview: FileViewState;

  /** The hit picked in each of the two lists. Without one the first counts. */
  #picked = $state.raw<Record<SearchBy, ProjectHit | null>>(NOTHING_KEPT.picked);

  readonly #bridge: Bridge;
  readonly #project: SessionFilesState;
  readonly #delay: number;
  /** By the session's id. */
  readonly #kept: Record<string, Kept> = {};
  /** The session the dialog was opened for. */
  #sessionId: string | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts the searches, so a late answer to an earlier text is dropped. */
  #asked = 0;
  /** Enter was pressed before the hits were there: the first one opens as soon as it is. */
  #openFirst = false;

  /** `project` is the view the dialog belongs to: hits open in its tree, and both share
   *  whether ignored files count. */
  constructor(bridge: Bridge, project: SessionFilesState, delay = TEXT_SEARCH_DELAY) {
    this.#bridge = bridge;
    this.#project = project;
    this.#delay = delay;
    this.preview = new FileViewState(bridge);
  }

  get hits(): (FoundFile | FoundLine)[] {
    return (this.by === 'name' ? this.files?.files : this.lines?.lines) ?? [];
  }

  /** The place of the picked hit in the list. */
  get selected(): number {
    const picked = this.#picked[this.by];

    return Math.max(
      0,
      this.hits.findIndex((hit) => isSame(hitOf(hit), picked)),
    );
  }

  get withIgnored(): boolean {
    return this.#project.showIgnored;
  }

  /** Without a repository nothing is ignored. */
  get canIgnore(): boolean {
    return this.#project.tree.inRepository;
  }

  /** Opens the dialog as it was left in the session shown. Its hits are looked for anew. */
  open(): void {
    const sessionId = this.#project.sessionId;
    if (sessionId === null || this.shown) return;

    if (sessionId !== this.#sessionId) {
      const kept = this.#kept[sessionId] ?? NOTHING_KEPT;
      this.#sessionId = sessionId;
      this.by = kept.by;
      this.text = kept.text;
      this.#picked = kept.picked;
      this.files = null;
      this.lines = null;
    }
    this.shown = true;
    // Whether files can be ignored is known from the tree, which another filter never read.
    if (!this.#project.tree.loaded) void this.#project.tree.load(this.withIgnored);
    this.#searchNow();
  }

  close(): void {
    if (!this.shown) return;

    this.shown = false;
    if (this.#sessionId !== null) {
      const { by, text } = this;
      this.#kept[this.#sessionId] = { by, text, picked: this.#picked };
    }
    this.#stop();
    this.preview.clear();
  }

  /** Types a text. A search in the files starts once the user pauses. */
  type(text: string): void {
    this.text = text;
    this.#picked = NOTHING_KEPT.picked;
    if (this.by === 'name') this.#searchNow();
    else this.#searchSoon();
  }

  /** Searches for the same text in the other way. */
  searchBy(by: SearchBy): void {
    if (by === this.by) return;

    this.by = by;
    this.#searchNow();
  }

  async toggleIgnored(): Promise<void> {
    const toggled = this.#project.toggleIgnored();
    this.#searchNow();
    await toggled;
  }

  /** Picks the hit at this place, or the nearest there is. */
  select(index: number): void {
    const hit = this.hits[Math.max(0, Math.min(index, this.hits.length - 1))];
    if (!hit) return;

    this.#picked = { ...this.#picked, [this.by]: hitOf(hit) };
    this.#showPreview();
  }

  /** Opens the picked hit in the tree, at its line if it has one. */
  openSelected(): void {
    if (this.searching) {
      this.#openFirst = true;
      return;
    }

    const hit = this.hits[this.selected];
    if (!hit) return;

    const { path, line } = hitOf(hit);
    this.#picked = { ...this.#picked, [this.by]: { path, line } };
    this.close();
    void this.#project.openInProject(path, line);
  }

  #searchSoon(): void {
    this.#stop();
    this.searching = true;
    this.#timer = setTimeout(() => void this.#search(), this.#delay);
  }

  #searchNow(): void {
    this.#stop();
    this.searching = true;
    void this.#search();
  }

  /** Ends the search that runs or waits. */
  #stop(): void {
    clearTimeout(this.#timer);
    // Only a running one is worth a word to the core.
    if (this.searching) void this.#bridge.cancelProjectSearch().catch(() => {});
    this.#asked += 1;
    this.#openFirst = false;
    this.searching = false;
  }

  async #search(): Promise<void> {
    const sessionId = this.#sessionId;
    if (sessionId === null) return;

    const asked = this.#asked;
    const { by, text, withIgnored } = this;
    let files: FoundFiles | null = null;
    let lines: FoundLines | null = null;
    try {
      if (by === 'name') {
        files = await this.#bridge.findProjectFiles(sessionId, text, withIgnored);
      } else {
        lines = await this.#bridge.findProjectText(sessionId, text, withIgnored);
      }
    } catch {
      // The dialog says that the search failed.
    }

    // The user may have typed on or closed the dialog in the meantime.
    if (asked !== this.#asked) return;

    if (by === 'name') this.files = files;
    else this.lines = lines;
    this.failed = files === null && lines === null;
    this.searching = false;
    if (this.#openFirst) this.openSelected();
    else this.#showPreview();
  }

  #showPreview(): void {
    const hit = this.hits[this.selected];
    if (!hit) {
      this.preview.clear();
      return;
    }

    const { path, line } = hitOf(hit);
    const folder = this.#project.projectPath;
    void this.preview.goTo(
      `${folder}/${path}`,
      folder,
      line === null ? null : { from: line, lines: [] },
    );
  }
}

function hitOf(found: FoundFile | FoundLine): ProjectHit {
  return { path: found.path, line: 'line' in found ? found.line : null };
}
