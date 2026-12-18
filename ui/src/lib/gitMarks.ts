// The names of branches and tags, and the marks they give the commits they point to.

import type { GitRef, MergeRequestMark } from './bridge';

/** A mark before the subject of a commit: the branches or the tag that point to it. */
export interface RefMark {
  text: string;
  kind: 'head' | GitRef['kind'];
}

/** The name of a branch or tag as it is written out: `origin/main`. */
export function refName(ref: Pick<GitRef, 'name' | 'remote'>): string {
  return ref.remote == null ? ref.name : `${ref.remote}/${ref.name}`;
}

/** The marks of each commit. A branch and its upstream on one commit share a mark (L3). */
export function marksOf(refs: GitRef[]): Map<string, RefMark[]> {
  const marks = new Map<string, RefMark[]>();
  const shared = new Set<string>();
  const weight = (ref: GitRef) => (ref.current ? 0 : { local: 1, remote: 2, tag: 3 }[ref.kind]);

  for (const ref of [...refs].sort((a, b) => weight(a) - weight(b))) {
    if (shared.has(ref.id)) continue;

    let text = refName(ref);
    const upstream = refs.find(({ id }) => id === ref.upstream);
    if (upstream && upstream.commit === ref.commit) {
      shared.add(upstream.id);
      text = `${text} · ${refName(upstream)}`;
    }
    const all = marks.get(ref.commit) ?? [];
    marks.set(ref.commit, [...all, { text, kind: ref.current ? 'head' : ref.kind }]);
  }

  return marks;
}

/**
 * The open merge requests at each commit (spec 0027, O3): at the head of each, and where its
 * source branch stands on a remote.
 */
export function requestsByCommit(
  requests: MergeRequestMark[],
  refs: GitRef[],
): Map<string, MergeRequestMark[]> {
  const found = new Map<string, MergeRequestMark[]>();
  const add = (commit: string, request: MergeRequestMark) => {
    const all = found.get(commit) ?? [];
    if (!all.some((known) => known.number === request.number)) {
      found.set(commit, [...all, request]);
    }
  };
  for (const request of requests) {
    add(request.head, request);
    for (const ref of refs) {
      if (ref.kind === 'remote' && ref.name === request.sourceBranch) add(ref.commit, request);
    }
  }
  return found;
}
