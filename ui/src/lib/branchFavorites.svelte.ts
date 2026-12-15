// The branches and tags the user marked as favorites in the Git log (spec 0021, B9), per
// project. A thing of the display: the UI keeps it itself, Git does not know of it.
import { KEEPS_NOTHING, type Kept } from './kept';

const KEPT_NAME = 'git-log-favorites';

function read(kept: Kept): Record<string, string[]> {
  try {
    const all: unknown = JSON.parse(kept.read(KEPT_NAME) ?? '{}');
    if (typeof all !== 'object' || all === null) return {};

    return Object.fromEntries(
      Object.entries(all).flatMap(([path, ids]) =>
        Array.isArray(ids) ? [[path, ids.filter((id) => typeof id === 'string')]] : [],
      ),
    );
  } catch {
    // What cannot be read counts as "no favorites".
    return {};
  }
}

export class BranchFavoritesState {
  /** The ids of the branches and tags, by the path of their project. */
  #all = $state.raw<Record<string, string[]>>({});
  readonly #kept: Kept;

  /** `kept` is where the choice survives a restart. */
  constructor(kept: Kept = KEEPS_NOTHING) {
    this.#kept = kept;
    this.#all = read(kept);
  }

  /** One that is gone stays in here: it is a favorite again once it is back. */
  of(projectPath: string): string[] {
    return this.#all[projectPath] ?? [];
  }

  has(projectPath: string, id: string): boolean {
    return this.of(projectPath).includes(id);
  }

  toggle(projectPath: string, id: string): void {
    const ids = this.of(projectPath);
    const changed = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

    this.#all = { ...this.#all, [projectPath]: changed };
    this.#kept.write(KEPT_NAME, JSON.stringify(this.#all));
  }
}
