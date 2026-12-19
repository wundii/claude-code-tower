// Which projects of the side bar are collapsed, so that only their own row shows (spec 0017,
// K1 to K5). A thing of the display: the UI keeps it itself, the core does not know of it.
import { KEEPS_NOTHING, type Kept } from './kept';

/** The name the folders of the collapsed projects are kept under. */
const KEPT_NAME = 'collapsed-projects';

function readPaths(kept: Kept): string[] {
  try {
    const paths: unknown = JSON.parse(kept.read(KEPT_NAME) ?? '[]');
    return Array.isArray(paths) ? paths.filter((path) => typeof path === 'string') : [];
  } catch {
    // What cannot be read counts as "nothing is collapsed".
    return [];
  }
}

export class CollapsedProjectsState {
  /** The folders of the collapsed projects. */
  #paths = $state<string[]>([]);
  readonly #kept: Kept;

  /** `kept` is where the choice survives a restart. */
  constructor(kept: Kept = KEEPS_NOTHING) {
    this.#kept = kept;
    this.#paths = readPaths(kept);
  }

  has(projectPath: string): boolean {
    return this.#paths.includes(projectPath);
  }

  /** Collapses an open project and opens a collapsed one. */
  toggle(projectPath: string): void {
    this.#keep(
      this.has(projectPath)
        ? this.#paths.filter((path) => path !== projectPath)
        : [...this.#paths, projectPath],
    );
  }

  /** Whether any of `projectPaths` is open, apart from the one that is active. */
  anyOpen(projectPaths: string[], active: string | null): boolean {
    return projectPaths.some((path) => path !== active && !this.has(path));
  }

  /** Collapses all of `projectPaths` but the active one: that one stays as it is. */
  collapseAll(projectPaths: string[], active: string | null): void {
    const more = projectPaths.filter((path) => path !== active && !this.has(path));
    this.#keep([...this.#paths, ...more]);
  }

  /** Opens all projects. */
  expandAll(): void {
    this.#keep([]);
  }

  #keep(paths: string[]): void {
    this.#paths = paths;
    this.#kept.write(KEPT_NAME, JSON.stringify(this.#paths));
  }
}
