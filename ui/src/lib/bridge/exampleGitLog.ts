// The Git log of the example bridge (spec 0021): one history for every project, narrowed
// here in a simple way. The real filters are Git's.

import type {
  RemoteError,
  CommitDetail,
  CommitFile,
  FileDiff,
  GitAuthor,
  GitLogCommit,
  GitRefs,
} from '.';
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
  | 'gitRefs'
  | 'gitDistance'
  | 'gitFetch'
  | 'gitPull'
  | 'gitCheckout'
  | 'gitPushPreview'
  | 'gitPush'
  | 'gitCancel'
  | 'gitLogPage'
  | 'gitAuthors'
  | 'gitPaths'
  | 'gitCommit'
  | 'gitRange'
  | 'gitCommitDiff'
> {
  let refs = example.refs as GitRefs;

  function branchNamed(name: string) {
    const found = refs.refs.find((ref) => ref.kind === 'local' && ref.name === name);
    if (!found) throw { problem: { kind: 'branchGone' }, output: '' } satisfies RemoteError;
    return found;
  }

  /** The branch is level with its upstream from now on. */
  function settle(name: string) {
    refs = {
      ...refs,
      unpushed: name === 'main' ? [] : refs.unpushed,
      refs: refs.refs.map((ref) =>
        ref.kind === 'local' && ref.name === name
          ? { ...ref, upstream: `refs/remotes/origin/${name}`, ahead: 0, behind: 0 }
          : ref,
      ),
    };
  }

  return {
    gitRefs: async () => refs,

    gitDistance: async () => ({
      toPull: refs.refs.find((ref) => ref.current)?.behind ?? 0,
      toPush: refs.unpushed.length,
    }),

    gitFetch: async () => ({ commits: 0, remotes: [] }),

    gitPull: async (_projectPath, branch) => {
      const { behind } = branchNamed(branch);
      settle(branch);
      return { commits: behind };
    },

    gitCheckout: async (_projectPath, id) => {
      const chosen = refs.refs.find((ref) => ref.id === id && ref.kind !== 'tag');
      if (!chosen) throw { problem: { kind: 'branchGone' }, output: '' } satisfies RemoteError;
      const local = refs.refs.find((ref) => ref.kind === 'local' && ref.name === chosen.name);
      const made = local ?? {
        ...chosen,
        id: `refs/heads/${chosen.name}`,
        kind: 'local' as const,
        remote: null,
        upstream: chosen.id,
        ahead: 0,
        behind: 0,
      };
      refs = {
        ...refs,
        head: made.commit,
        refs: [...refs.refs, ...(local ? [] : [made])].map((ref) => ({
          ...ref,
          current: ref.id === made.id,
        })),
      };
      return { branch: made.name, created: local === undefined };
    },

    gitPushPreview: async (_projectPath, branch, remote) => {
      const { commit, upstream } = branchNamed(branch);
      const there = refs.refs
        .filter((ref) => ref.kind === 'remote' && (upstream == null || ref.id === upstream))
        .map((ref) => ref.commit);
      const known = reachable(there);
      const out = reachable([commit]);
      const missing = commits
        .filter(({ id }) => out.has(id) && !known.has(id))
        .map((found) => ({ ...found, graph: null }));

      return {
        branch,
        commit,
        remote: remote ?? 'origin',
        remotes: ['origin'],
        setsUpstream: upstream == null,
        behind: false,
        commits: missing,
        count: missing.length,
      };
    },

    gitPush: async (_projectPath, branch) => {
      settle(branch);
      return { link: null };
    },

    gitCancel: async () => {},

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
