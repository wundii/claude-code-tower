// How each kind of change in a timeline is named and which tone it has. The timeline dialog
// and the overview of a project draw from it.
import type { TextKey, TimelineKind } from './bridge';

/**
 * What a change did, as a colour: something was made, changed, removed or sent off, or the
 * user was asked.
 */
export type TimelineTone = 'made' | 'changed' | 'gone' | 'sent' | 'asked';

export const TIMELINE_KINDS: Record<TimelineKind, { text: TextKey; tone: TimelineTone }> = {
  fileCreated: { text: 'timeline.kind.file_created', tone: 'made' },
  fileChanged: { text: 'timeline.kind.file_changed', tone: 'changed' },
  fileDeleted: { text: 'timeline.kind.file_deleted', tone: 'gone' },
  branchCreated: { text: 'timeline.kind.branch_created', tone: 'made' },
  branchUpdated: { text: 'timeline.kind.branch_updated', tone: 'changed' },
  branchDeleted: { text: 'timeline.kind.branch_deleted', tone: 'gone' },
  commit: { text: 'timeline.kind.commit', tone: 'sent' },
  push: { text: 'timeline.kind.push', tone: 'sent' },
  stashCreated: { text: 'timeline.kind.stash_created', tone: 'made' },
  stashUpdated: { text: 'timeline.kind.stash_updated', tone: 'changed' },
  stashDeleted: { text: 'timeline.kind.stash_deleted', tone: 'gone' },
  question: { text: 'timeline.kind.question', tone: 'asked' },
};

export function isFileChange(kind: TimelineKind): boolean {
  return kind === 'fileCreated' || kind === 'fileChanged' || kind === 'fileDeleted';
}

/** A file's path as it is shown in a project: from the project's folder on. */
export function pathInProject(path: string, projectPath: string): string {
  return path.startsWith(`${projectPath}/`) ? path.slice(projectPath.length + 1) : path;
}
