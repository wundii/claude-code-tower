// What the overview of a project shows besides its sessions (spec 0017): its latest changes
// and the earlier sessions that can be taken up. Both come from the core and are read when
// the overview opens.
import type { Bridge, Project, ResumableSession, TimelineEntry } from './bridge';

/** How many of the latest changes the overview shows. */
const SHOWN_CHANGES = 8;
/** How many earlier sessions the overview offers. */
const SHOWN_RESUMABLE = 5;

export class ProjectOverviewState {
  /** The latest changes of the project, the newest first. */
  changes = $state.raw<TimelineEntry[]>([]);
  /** The earlier sessions of the project's folder, the most recent first. */
  resumable = $state.raw<ResumableSession[]>([]);
  /** Both are still on their way. */
  loading = $state(false);

  readonly #bridge: Bridge;
  /** The folder of the project that was asked for last, or `null` for none. */
  #path: string | null = null;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /**
   * Reads what the overview of the project shows. `null` empties it. Nothing can be read in a
   * folder that is gone, so such a project shows neither changes nor earlier sessions.
   */
  async show(project: Pick<Project, 'path' | 'folderMissing'> | null): Promise<void> {
    const path = project === null || project.folderMissing ? null : project.path;
    this.#path = path;
    this.changes = [];
    this.resumable = [];
    this.loading = path !== null;
    if (path === null) return;

    const [timeline, resumable] = await Promise.all([
      this.#bridge.loadProjectTimeline(path).catch((): TimelineEntry[] => []),
      this.#bridge.listResumableSessions(path).catch((): ResumableSession[] => []),
    ]);

    // The user may have opened another overview in the meantime.
    if (this.#path !== path) return;

    // The core orders the timeline by time, the oldest first: its end is the latest.
    this.changes = timeline.slice(-SHOWN_CHANGES).reverse();
    this.resumable = resumable.slice(0, SHOWN_RESUMABLE);
    this.loading = false;
  }
}
