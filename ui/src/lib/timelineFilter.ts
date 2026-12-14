// Which changes of a timeline are shown: those of one kind that fit what the user typed.

import type { TimelineEntry, TimelineKind } from './bridge';

/** The kinds of changes the user can narrow the timeline to. */
export type TimelineFilter =
  'all' | 'files' | 'branches' | 'commits' | 'stashes' | 'questions' | 'failed';

export const TIMELINE_FILTERS: TimelineFilter[] = [
  'all',
  'files',
  'branches',
  'commits',
  'stashes',
  'questions',
  'failed',
];

const FILTER_OF: Record<TimelineKind, TimelineFilter> = {
  fileCreated: 'files',
  fileChanged: 'files',
  fileDeleted: 'files',
  branchCreated: 'branches',
  branchUpdated: 'branches',
  branchDeleted: 'branches',
  commit: 'commits',
  push: 'commits',
  stashCreated: 'stashes',
  stashUpdated: 'stashes',
  stashDeleted: 'stashes',
  question: 'questions',
};

/** Whether the change belongs to what the filter lets through. */
export function passes(entry: TimelineEntry, filter: TimelineFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'failed') return entry.event.failed;

  return FILTER_OF[entry.event.kind] === filter;
}

/**
 * Whether the change fits what the user typed: every word must be in what was changed, in
 * the name of the kind, in the title of the session or in the project folder. Case does
 * not matter.
 */
export function fits(entry: TimelineEntry, query: string, kindName: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [entry.event.subject, kindName, entry.sessionTitle ?? '', entry.projectPath]
    .join('\n')
    .toLowerCase();

  return words.every((word) => text.includes(word));
}

/** How many changes each filter lets through. */
export function countsOf(entries: TimelineEntry[]): Record<TimelineFilter, number> {
  const counts = { all: 0, files: 0, branches: 0, commits: 0, stashes: 0, questions: 0, failed: 0 };
  for (const entry of entries) {
    counts.all += 1;
    counts[FILTER_OF[entry.event.kind]] += 1;
    if (entry.event.failed) counts.failed += 1;
  }

  return counts;
}
