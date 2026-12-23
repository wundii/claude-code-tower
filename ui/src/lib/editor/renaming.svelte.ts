// Renaming a name in the whole project (spec 0045, U1 to U5): what the dialog shows until the
// user says yes. The core works out the places and writes all files or none.

import type { Bridge, RenameError, RenamePreview } from '../bridge';
import type { Place } from './codeBuffer';

/** The name that gets another one. */
export interface Named extends Place {
  path: string;
  name: string;
}

/** A file or folder that lies somewhere else after a rename. */
export interface Move {
  from: string;
  to: string;
}

/** How long the name rests before its places are looked for. */
const LOOK_AFTER_MS = 250;

export class RenamingState {
  /** What is renamed, while the dialog is open. */
  named = $state.raw<Named | null>(null);
  /** What the new name changes, once that is known. */
  preview = $state.raw<RenamePreview | null>(null);
  /** The places are being looked for. */
  looking = $state(false);
  /** The files are being written. */
  busy = $state(false);
  error = $state.raw<RenameError | null>(null);

  readonly #bridge: Bridge;
  /** Counts on with each question, so that only the last answer counts. */
  #asked = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  start(named: Named): void {
    this.cancel();
    this.named = named;
  }

  cancel(): void {
    clearTimeout(this.#timer);
    this.#asked += 1;
    this.named = null;
    this.preview = null;
    this.looking = false;
    this.error = null;
  }

  /** Looks for what the new name changes, a moment after the last key. */
  look(newName: string): void {
    const { named } = this;
    clearTimeout(this.#timer);
    const asked = ++this.#asked;
    const name = newName.trim();
    this.preview = null;
    this.error = null;
    this.looking = named !== null && name !== '' && name !== named.name;
    if (!this.looking || named === null) return;

    this.#timer = setTimeout(() => {
      void this.#bridge.previewRename(named.path, named.line, named.column, name).then(
        (preview) => {
          if (asked !== this.#asked) return;
          this.preview = preview;
          this.looking = false;
        },
        (error: unknown) => {
          if (asked !== this.#asked) return;
          this.error = renameErrorOf(error);
          this.looking = false;
        },
      );
    }, LOOK_AFTER_MS);
  }

  /** Carries out what is shown. Answers the files and folders that moved, or `null` if nothing was done. */
  async run(): Promise<Move[] | null> {
    const { preview } = this;
    if (preview === null || this.busy) return null;
    this.busy = true;
    try {
      await this.#bridge.renameCode(preview.plan);
    } catch (error) {
      this.error = renameErrorOf(error);
      this.preview = null;
      return null;
    } finally {
      this.busy = false;
    }
    this.cancel();

    return [...preview.files, ...preview.folders].flatMap(({ path, newPath }) =>
      newPath ? [{ from: path, to: newPath }] : [],
    );
  }
}

/** Where a path leads after the moves, be it moved itself or with its folder. */
export function movedPath(moves: Move[], path: string): string {
  for (const { from, to } of moves) {
    if (path === from) return to;
    if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
  }
  return path;
}

export function renameErrorOf(error: unknown): RenameError {
  const known = typeof error === 'object' && error !== null && 'kind' in error;
  return known ? (error as RenameError) : { kind: 'notPossible', reason: null };
}
