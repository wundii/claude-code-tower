// The timeline as the dialog shows it: what one session or all sessions of a project
// changed. All of it comes from the core.

import type { Bridge, Project, Session, TimelineEntry } from './bridge';

/** Whose changes the timeline shows. */
export type TimelineScope =
  | { kind: 'session'; sessionId: string; title: string; projectPath: string }
  | { kind: 'project'; path: string; name: string }
  | { kind: 'all' };

export class TimelineState {
  /** `null` if the dialog is closed. Raw, so it can be compared with what was handed in. */
  scope = $state.raw<TimelineScope | null>(null);
  /** The changes, the oldest first. */
  entries = $state<TimelineEntry[]>([]);
  /** `false` while the changes are on their way. */
  loaded = $state(false);

  readonly #bridge: Bridge;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /** Shows what the session changed. */
  async openSession(session: Session, title: string): Promise<void> {
    await this.#open(
      { kind: 'session', sessionId: session.id, title, projectPath: session.projectPath },
      () => this.#bridge.loadSessionTimeline(session.id),
    );
  }

  /** Shows what all sessions of the project changed. */
  async openProject(project: Project): Promise<void> {
    await this.#open({ kind: 'project', path: project.path, name: project.name }, () =>
      this.#bridge.loadProjectTimeline(project.path),
    );
  }

  /** Shows what all sessions of all projects changed. */
  async openAll(): Promise<void> {
    await this.#open({ kind: 'all' }, () => this.#bridge.loadGlobalTimeline());
  }

  close(): void {
    this.scope = null;
  }

  async #open(scope: TimelineScope, load: () => Promise<TimelineEntry[]>): Promise<void> {
    this.scope = scope;
    this.entries = [];
    this.loaded = false;

    const entries = await load();
    // The user may have closed the dialog or opened another timeline in the meantime.
    if (this.scope !== scope) return;

    this.entries = entries;
    this.loaded = true;
  }
}
