// The Git log of the example bridge (spec 0021): one history for every project, narrowed
// here in a simple way. The real filters are Git's.

import type { CommitDetail, CommitFile, FileDiff, GitAuthor, GitLogCommit, GitRefs } from '.';
import type { Bridge } from '.';
import example from './generated/example-git-log.json';

const commits = example.commits as GitLogCommit[];
const details = example.details as Record<string, CommitDetail>;

/** The commits that can be reached from these ones. */
function reachable(from: string[]): Set<string> {
  const found = new Set<string>();
  const open = [...from];
  while (open.length > 0) {
    const id = open.pop()!;
    if (found.has(id)) continue;
    found.add(id);
    open.push(...(commits.find((commit) => commit.id === id)?.parents ?? []));
  }
  return found;
}

function changes(id: string, paths: string[]): boolean {
  return (details[id]?.files ?? []).some((file) =>
    paths.some((path) => file.path === path || file.path.startsWith(path)),
  );
}

export function exampleGitLog(): Pick<
  Bridge,
  'gitRefs' | 'gitLogPage' | 'gitAuthors' | 'gitPaths' | 'gitCommit' | 'gitRange' | 'gitCommitDiff'
> {
  return {
    gitRefs: async () => example.refs as GitRefs,

    gitLogPage: async (_projectPath, filter, skip, count) => {
      const text = filter.text.toLowerCase();
      const tips = (example.refs as GitRefs).refs
        .filter((ref) => filter.refs.includes(ref.id))
        .map((ref) => ref.commit);
      const shown = tips.length > 0 ? reachable(tips) : null;
      const found = commits.filter(
        (commit) =>
          (shown === null || shown.has(commit.id)) &&
          (commit.id.startsWith(text) ||
            (details[commit.id]?.message ?? '').toLowerCase().includes(text)) &&
          (filter.authors.length === 0 || filter.authors.includes(commit.email)) &&
          (filter.since == null || commit.atSeconds >= filter.since) &&
          (filter.until == null || commit.atSeconds <= filter.until) &&
          (filter.paths.length === 0 || changes(commit.id, filter.paths)),
      );
      const whole = found.length === commits.length;

      return {
        commits: found
          .slice(skip, skip + count)
          .map((commit) => (whole ? commit : { ...commit, graph: null })),
        open: [],
        more: found.length > skip + count,
      };
    },

    gitAuthors: async () => example.authors as GitAuthor[],

    gitPaths: async (_projectPath, text) => {
      const files = Object.values(details).flatMap((detail) =>
        detail.files.map((file) => file.path),
      );
      const folders = files.flatMap((path) =>
        [...path.matchAll(/\//g)].map((slash) => path.slice(0, slash.index + 1)),
      );

      return [...new Set([...folders, ...files])]
        .filter((path) => path.toLowerCase().includes(text.toLowerCase()))
        .sort();
    },

    gitCommit: async (_projectPath, id) => details[id] ?? null,

    gitRange: async (_projectPath, oldest, newest) => {
      const first = commits.findIndex((commit) => commit.id === newest);
      const last = commits.findIndex((commit) => commit.id === oldest);
      const files = new Map<string, CommitFile>();
      for (const commit of commits.slice(first, last + 1)) {
        for (const file of details[commit.id]?.files ?? []) {
          if (!files.has(file.path)) files.set(file.path, file);
        }
      }

      return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
    },

    gitCommitDiff: async (_projectPath, _root, _oldest, _newest, path) => {
      const diff = (example.diffs as Record<string, FileDiff>)[path];

      return (
        diff ?? {
          diff: '',
          language: '',
          image: null,
          missing: true,
          shortened: false,
          compared: true,
          edits: [],
        }
      );
    },
  };
}
