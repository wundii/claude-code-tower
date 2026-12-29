// Fetch, pull, push and checkout of the Git log (spec 0021, H1 to R4, K1 to K4): what is under way in which
// project, what the user is asked before, and how it ended. What may be done is the core's
// to say (ADR 0016).

import type {
  Bridge,
  CommitDetail,
  CommitFile,
  FileDiff,
  GitRef,
  PushPreview,
  RemoteDistance,
  RemoteError,
  Session,
} from './bridge';
import type { Translate } from './i18n';
import type { ToastAction, ToastKind } from './toasts.svelte';

export type RemoteAction =
  { kind: 'fetch' } | { kind: 'pull' | 'push' | 'checkout'; branch: string };

/** A change of the checked out files the user is asked about, because Claude is at work. */
export type AskedChange =
  | { kind: 'pull'; projectPath: string; branch: string }
  | { kind: 'checkout'; projectPath: string; ref: GitRef };

/** What it needs of the rest of the UI. */
export interface RemoteSurroundings {
  t: Translate;
  toast: (kind: ToastKind, text: string, action?: ToastAction) => void;
  /** Claude works in a session of this project right now. */
  isAtWork: (projectPath: string) => boolean;
  /** Branches or files of the project may have changed. */
  onChanged: (projectPath: string) => void;
  /** "Fetch all" ended well; merge requests may want to follow (spec 0027, N1). */
  onFetched?: (projectPath: string) => void;
  openLink: (address: string) => void;
}

export class GitRemoteState {
  /** What is under way, by the path of the project. */
  running = $state.raw<Record<string, RemoteAction | undefined>>({});
  /** The pull or checkout the user is asked about, because Claude is at work. */
  asking = $state.raw<AskedChange | null>(null);
  /** The push the user looks at before it goes out. */
  push = $state.raw<{ projectPath: string; preview: PushPreview } | null>(null);
  /** What Git said about a failure, while the user looks at it. */
  output = $state<string | null>(null);
  /** What to pull and to push for what is checked out, by the path of the project. */
  distance = $state.raw<Record<string, RemoteDistance | undefined>>({});

  readonly #bridge: Bridge;
  readonly #around: RemoteSurroundings;
  /** Counts the previews, so a late one does not replace a newer one. */
  #previewed = 0;
  /** Which sessions were working when they were last heard of, by their id. */
  readonly #working: Record<string, boolean> = {};

  constructor(bridge: Bridge, around: RemoteSurroundings) {
    this.#bridge = bridge;
    this.#around = around;
  }

  /** Asks again what a pull of the project would bring in and a push take out. */
  async measure(projectPath: string): Promise<void> {
    let found: RemoteDistance = { toPull: 0, toPush: 0 };
    try {
      found = await this.#bridge.gitDistance(projectPath);
    } catch {
      // Without Git there is nothing to pull or push.
    }
    const known = this.distance[projectPath];
    if (known?.toPull !== found.toPull || known.toPush !== found.toPush) {
      this.distance = { ...this.distance, [projectPath]: found };
    }
  }

  /**
   * A session was opened or changed. Asking takes Git several processes, so it is asked only
   * when a session has stopped working: until then its commits may not be all.
   */
  async sessionChanged(session: Session): Promise<void> {
    const worked = this.#working[session.id] === true;
    this.#working[session.id] = session.state === 'working';
    if (worked && session.state !== 'working') await this.measure(session.projectPath);
  }

  /** Gets the new commits of all remotes. */
  async fetch(projectPath: string): Promise<void> {
    const { t, toast } = this.#around;

    await this.#run(projectPath, { kind: 'fetch' }, async () => {
      const { commits, remotes } = await this.#bridge.gitFetch(projectPath);
      this.#around.onFetched?.(projectPath);
      if (commits === 0) toast('success', t('git_log.remote.up_to_date'));
      else {
        const values = { remotes: remotes.join(', '), count: `${commits}` };
        toast('success', t('git_log.remote.fetched', values));
      }
    });
  }

  /** Pulls a branch. Files of the checked out one may be in use by Claude: then it asks. */
  async pull(projectPath: string, branch: string, current: boolean): Promise<void> {
    if (current && this.#around.isAtWork(projectPath)) {
      this.asking = { kind: 'pull', projectPath, branch };
      return;
    }
    await this.#pull(projectPath, branch);
  }

  /** Checks out a branch. It changes the files Claude may be using: then it asks. */
  async checkout(projectPath: string, ref: GitRef): Promise<void> {
    if (this.#around.isAtWork(projectPath)) {
      this.asking = { kind: 'checkout', projectPath, ref };
      return;
    }
    await this.#checkout(projectPath, ref);
  }

  async confirm(): Promise<void> {
    const asked = this.asking;
    this.asking = null;
    if (asked?.kind === 'pull') await this.#pull(asked.projectPath, asked.branch);
    else if (asked?.kind === 'checkout') await this.#checkout(asked.projectPath, asked.ref);
  }

  cancelAsking(): void {
    this.asking = null;
  }

  async #checkout(projectPath: string, ref: GitRef): Promise<void> {
    const { t, toast } = this.#around;
    const branch = ref.name;

    await this.#run(projectPath, { kind: 'checkout', branch }, async () => {
      const done = await this.#bridge.gitCheckout(projectPath, ref.id);
      const target = `${ref.remote}/${ref.name}`;
      toast(
        'success',
        done.created
          ? t('git_log.remote.checked_out_new', { branch: done.branch, target })
          : t('git_log.remote.checked_out', { branch: done.branch }),
      );
    });
  }

  async #pull(projectPath: string, branch: string): Promise<void> {
    const { t, toast } = this.#around;

    await this.#run(projectPath, { kind: 'pull', branch }, async () => {
      const { commits } = await this.#bridge.gitPull(projectPath, branch);
      if (commits === 0) toast('success', t('git_log.remote.pull_current', { branch }));
      else toast('success', t('git_log.remote.pulled', { branch, count: `${commits}` }));
    });
  }

  /** Shows what a push of the branch would send, to this remote if it is new there. */
  async preparePush(projectPath: string, branch: string, remote?: string): Promise<void> {
    const previewed = ++this.#previewed;
    try {
      const preview = await this.#bridge.gitPushPreview(projectPath, branch, remote ?? null);
      if (previewed === this.#previewed) this.push = { projectPath, preview };
    } catch (error) {
      this.#fail({ kind: 'push', branch }, error);
    }
  }

  /** A commit of the push, with its files. */
  loadCommit(projectPath: string, id: string): Promise<CommitDetail | null> {
    return this.#bridge.gitCommit(projectPath, id);
  }

  /** How a file differs in a commit of the push. */
  async loadCommitDiff(
    projectPath: string,
    id: string,
    file: CommitFile,
  ): Promise<FileDiff | null> {
    const refs = await this.#bridge.gitRefs(projectPath);
    if (refs === null) return null;

    return this.#bridge.gitCommitDiff(
      projectPath,
      refs.root,
      id,
      id,
      file.path,
      file.before ?? null,
    );
  }

  async confirmPush(): Promise<void> {
    const push = this.push;
    this.closePush();
    if (push === null) return;

    const { t, toast, openLink } = this.#around;
    const { projectPath, preview } = push;
    const { branch, remote, commit, count } = preview;
    await this.#run(projectPath, { kind: 'push', branch }, async () => {
      const { link } = await this.#bridge.gitPush(projectPath, branch, remote, commit);
      const text = t('git_log.remote.pushed', { target: `${remote}/${branch}`, count: `${count}` });
      const action =
        link == null
          ? undefined
          : { label: t('git_log.remote.open_link'), run: () => openLink(link) };
      toast('success', text, action);
    });
  }

  closePush(): void {
    this.#previewed += 1;
    this.push = null;
  }

  /** Stops what is under way. What has come in until then stays. */
  async cancel(projectPath: string): Promise<void> {
    await this.#bridge.gitCancel(projectPath);
  }

  closeOutput(): void {
    this.output = null;
  }

  async #run(projectPath: string, action: RemoteAction, work: () => Promise<void>): Promise<void> {
    if (this.running[projectPath]) return;

    this.running = { ...this.running, [projectPath]: action };
    try {
      await work();
    } catch (error) {
      this.#fail(action, error);
    } finally {
      this.running = { ...this.running, [projectPath]: undefined };
      // Also after a failure: one of several remotes may have been fetched.
      this.#around.onChanged(projectPath);
      void this.measure(projectPath);
    }
  }

  #fail(action: RemoteAction, error: unknown): void {
    const { t, toast } = this.#around;
    const output = (error as Partial<RemoteError> | null)?.output ?? '';
    const cancelled = (error as Partial<RemoteError> | null)?.problem?.kind === 'cancelled';
    const details =
      output === '' || cancelled
        ? undefined
        : { label: t('git_log.remote.details'), run: () => (this.output = output) };

    toast(cancelled ? 'info' : 'error', problemText(t, action, error), details);
  }
}

/** What went wrong, in a sentence (P2 to P5, U4, R1 to R4, K3, K4). */
export function problemText(t: Translate, action: RemoteAction, error: unknown): string {
  const problem = (error as Partial<RemoteError> | null)?.problem;
  const branch = action.kind === 'fetch' ? '' : action.branch;

  switch (problem?.kind) {
    case 'busy':
      return t('git_log.problem.busy');
    case 'branchGone':
      return t('git_log.problem.branch_gone', { branch });
    case 'noUpstream':
      return action.kind === 'push'
        ? t('git_log.problem.no_remote')
        : t('git_log.problem.no_upstream', { branch });
    case 'diverged':
      return t('git_log.problem.diverged', { branch, upstream: problem.upstream });
    case 'inTheWay':
      return t(
        action.kind === 'checkout'
          ? 'git_log.problem.in_the_way_checkout'
          : 'git_log.problem.in_the_way',
        { files: problem.files.join(', ') },
      );
    case 'otherWorktree':
      return t('git_log.problem.other_worktree', { branch, path: problem.path });
    case 'changed':
      return t('git_log.problem.changed', { branch });
    case 'behind':
      return t('git_log.problem.behind', { target: problem.target });
    case 'refused':
      return t('git_log.problem.refused', { branch });
    case 'authentication':
      return t('git_log.problem.authentication');
    case 'unreachable':
      return t('git_log.problem.unreachable');
    case 'timedOut':
      return t('git_log.problem.timed_out');
    case 'cancelled':
      return t('git_log.problem.cancelled');
    default:
      return action.kind === 'fetch'
        ? t('git_log.problem.fetch')
        : t(`git_log.problem.${action.kind}`, { branch });
  }
}
