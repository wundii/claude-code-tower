// The names of branches and tags, and the marks they give the commits they point to.

import type { GitRef } from './bridge';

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
