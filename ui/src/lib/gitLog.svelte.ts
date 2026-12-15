// The Git log of a project (spec 0021): its branches and tags, the loaded part of its history,
// what is picked in it and how it is narrowed. Git is the core's; this only keeps its answers.

import type {
  Bridge,
  CommitDetail,
  CommitFile,
  FileDiff,
  GitAuthor,
  GitLogCommit,
  GitLogFilter,
  GitRefs,
  Lane,
  Session,
} from './bridge';

/** How many commits are loaded at once. */
export const PAGE = 500;
/** How many pages a jump to a commit loads at most to find it. */
const JUMP_PAGES = 20;
/** How long after the last key the search starts. */
const SEARCH_DELAY_MS = 300;
/** How long the log waits for its content before it opens without it. */
const OPEN_DELAY_MS = 300;
const DAY = 24 * 60 * 60;

/** The last days, or from one day to another, both as `2026-12-31` and both included. */
export type DateFilter =
  { kind: 'last'; days: 1 | 7 | 30 } | { kind: 'range'; from: string; to: string };

export interface LogFilters {
  text: string;
  /** Ids of branches and tags. */
  refs: string[];
  /** E-mail addresses. */
  authors: string[];
  date: DateFilter | null;
  paths: string[];
}

export const NO_FILTERS: LogFilters = { text: '', refs: [], authors: [], date: null, paths: [] };

/** The project whose log is shown. */
export interface LogProject {
  path: string;
  name: string;
}

/** A file of the shown commit with how it differs there. */
export interface OpenDiff {
  file: CommitFile;
  /** `null` if there is none. */
  diff: FileDiff | null;
}

/** The first second of a day in the user's time zone, `days` later. */
function startOfDay(day: string, days = 0): number {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);

  return Math.floor(new Date(year, month - 1, date + days).getTime() / 1000);
}

/** The filter as the core takes it. `now` is in seconds since 1970. */
export function toCoreFilter(filters: LogFilters, now: number): GitLogFilter {
  const { date, ...rest } = filters;
  let since: number | null = null;
  let until: number | null = null;
  if (date?.kind === 'last') since = now - date.days * DAY;
  if (date?.kind === 'range') {
    if (date.from !== '') since = startOfDay(date.from);
    if (date.to !== '') until = startOfDay(date.to, 1) - 1;
  }

  return { ...rest, text: filters.text.trim(), since, until };
}

export function isFiltered(filters: LogFilters): boolean {
  return (
    filters.text.trim() !== '' ||
    filters.refs.length > 0 ||
    filters.authors.length > 0 ||
    filters.date !== null ||
    filters.paths.length > 0
  );
}

export class GitLogState {
  /** `null` while no log is shown. */
  project = $state.raw<LogProject | null>(null);
  /** `null` if Git is missing or could not read the project. */
  refs = $state.raw<GitRefs | null>(null);
  commits = $state.raw<GitLogCommit[]>([]);
  /** There are more commits than the loaded ones. */
  more = $state(false);
  /** The log is open, but Git has not answered yet. */
  opening = $state(false);
  /** More commits are on their way. */
  loadingMore = $state(false);
  /** The history is being read anew, e.g. for another filter. */
  loading = $state(false);
  filters = $state.raw<LogFilters>(NO_FILTERS);
  authors = $state.raw<GitAuthor[]>([]);

  /** The ids of the picked commits. */
  selected = $state.raw<string[]>([]);
  /** The commit the keyboard goes on from. */
  active = $state<string | null>(null);
  /** Set anew to bring a commit into sight. */
  wanted = $state.raw<{ id: string } | null>(null);

  /** The picked commit: `undefined` while on its way, `null` if there is none. */
  detail = $state.raw<CommitDetail | null | undefined>(null);
  /** With several commits picked: the files that differ from before the oldest to the newest. */
  range = $state.raw<CommitFile[] | null | undefined>(null);
  open = $state.raw<OpenDiff | null>(null);

  readonly #bridge: Bridge;
  /** The filters of each project, until Tower is quit (F8). */
  readonly #kept: Record<string, LogFilters | undefined> = {};
  readonly #working: Record<string, boolean | undefined> = {};
  /** Where a selection with Shift starts. */
  #anchor: string | null = null;
  #lanes: (Lane | null)[] = [];
  #query: GitLogFilter = toCoreFilter(NO_FILTERS, 0);
  /** Each counts its questions to the core, so a late answer does not replace a newer one. */
  #opened = 0;
  #listed = 0;
  #picked = 0;
  #diffed = 0;
  #nextPage: Promise<void> | null = null;
  #listing: Promise<void> = Promise.resolve();
  #searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
  }

  /**
   * Shows the log of a project, once its content is there. In a huge repository that takes
   * Git seconds; then it opens first and says that it reads.
   */
  async show(project: LogProject): Promise<void> {
    if (this.project?.path === project.path) return;

    const opened = ++this.#opened;
    const filters = this.#kept[project.path] ?? NO_FILTERS;
    const query = toCoreFilter(filters, Date.now() / 1000);
    const slow = setTimeout(() => {
      if (opened !== this.#opened) return;

      this.opening = true;
      this.#clear();
      this.filters = filters;
      this.project = project;
    }, OPEN_DELAY_MS);
    const [refs, page] = await Promise.all([
      this.#bridge.gitRefs(project.path),
      this.#bridge.gitLogPage(project.path, query, 0, PAGE, []),
    ]).catch(() => [null, null] as const);
    clearTimeout(slow);
    if (opened !== this.#opened) return;

    this.#listed += 1;
    this.#nextPage = null;
    this.#query = query;
    this.filters = filters;
    this.refs = page === null ? null : refs;
    this.commits = page?.commits ?? [];
    this.more = page?.more ?? false;
    this.#lanes = page?.open ?? [];
    this.loading = false;
    this.loadingMore = false;
    this.authors = [];
    this.project = project;
    this.opening = false;

    const head = refs?.head ?? null;
    const isLoaded = this.commits.some(({ id }) => id === head);
    // Branches with newer commits can push what is checked out far down.
    const isBelow = head !== null && !isLoaded && this.more && !isFiltered(filters);
    const first = isLoaded || isBelow ? head : this.commits[0]?.id;
    this.#choose(first == null ? [] : [first], first ?? null);
    if (first != null) this.wanted = { id: first };
    if (isBelow) void this.#seek(head);
  }

  /** Loads on until the commit is there, and shows it if it is still the picked one. */
  async #seek(id: string): Promise<void> {
    const listed = this.#listed;
    const isThere = () => this.commits.some((commit) => commit.id === id);
    for (let pages = 0; !isThere() && this.more && pages < JUMP_PAGES; pages += 1) {
      await this.loadMore();
      if (listed !== this.#listed) return;
    }
    if (isThere() && this.selected.length === 1 && this.selected[0] === id) this.wanted = { id };
  }

  /** Nothing of the project before is left to be seen. */
  #clear(): void {
    this.#listed += 1;
    this.#nextPage = null;
    this.refs = null;
    this.commits = [];
    this.more = false;
    this.loading = false;
    this.loadingMore = false;
    this.authors = [];
    this.#choose([], null);
  }

  close(): void {
    this.#opened += 1;
    this.#listed += 1;
    clearTimeout(this.#searchTimer);
    this.project = null;
    this.opening = false;
  }

  /** The next commits, as the end of the loaded ones comes into sight. */
  loadMore(): Promise<void> {
    if (this.#nextPage !== null) return this.#nextPage;
    const project = this.project;
    if (project === null || !this.more || this.loading) return Promise.resolve();

    const listed = this.#listed;
    const load = async () => {
      const page = await this.#bridge
        .gitLogPage(project.path, this.#query, this.commits.length, PAGE, this.#lanes)
        .catch(() => null);
      if (listed !== this.#listed) return;

      this.#nextPage = null;
      this.loadingMore = false;
      this.commits = [...this.commits, ...(page?.commits ?? [])];
      this.more = page?.more ?? false;
      this.#lanes = page?.open ?? [];
    };
    this.loadingMore = true;
    this.#nextPage = load();

    return this.#nextPage;
  }

  /** Narrows the history. What is not named stays as it is. */
  narrow(changes: Partial<LogFilters>): Promise<void> {
    if (this.project === null) return Promise.resolve();

    clearTimeout(this.#searchTimer);
    this.filters = { ...this.filters, ...changes };
    this.#kept[this.project.path] = this.filters;
    this.#listing = this.#list(PAGE);

    return this.#listing;
  }

  /** Searches for the text once nothing was typed for a moment. */
  search(text: string): void {
    if (this.project === null) return;

    this.filters = { ...this.filters, text };
    this.#kept[this.project.path] = this.filters;
    clearTimeout(this.#searchTimer);
    this.#searchTimer = setTimeout(() => void this.narrow({}), SEARCH_DELAY_MS);
  }

  resetFilters(): Promise<void> {
    return this.narrow(NO_FILTERS);
  }

  /** Filters by a branch or tag, or no longer by it. */
  toggleRef(id: string): Promise<void> {
    const { refs } = this.filters;

    return this.narrow({
      refs: refs.includes(id) ? refs.filter((other) => other !== id) : [...refs, id],
    });
  }

  /** Reads at least `count` commits of the history anew. */
  async #list(count: number): Promise<void> {
    const project = this.project;
    if (project === null) return;

    const listed = ++this.#listed;
    this.#nextPage = null;
    this.loadingMore = false;
    this.loading = true;
    const query = toCoreFilter(this.filters, Date.now() / 1000);
    let commits: GitLogCommit[] = [];
    let lanes: (Lane | null)[] = [];
    let more = true;
    while (more && commits.length < count) {
      const page = await this.#bridge
        .gitLogPage(project.path, query, commits.length, PAGE, lanes)
        .catch(() => null);
      if (listed !== this.#listed) return;

      commits = [...commits, ...(page?.commits ?? [])];
      lanes = page?.open ?? [];
      more = page?.more ?? false;
    }

    this.#query = query;
    this.commits = commits;
    this.more = more;
    this.#lanes = lanes;
    this.loading = false;

    // What is picked stays so as long as it is in the list.
    const still = this.selected.filter((id) => commits.some((commit) => commit.id === id));
    if (still.length === this.selected.length && still.length > 0) return;
    const first = still.length > 0 ? still : commits.slice(0, 1).map(({ id }) => id);
    this.#choose(first, first[0] ?? null);
  }

  /** Reads branches and history anew if a branch, a tag or HEAD moved (N1). */
  async refresh(): Promise<void> {
    const project = this.project;
    if (project === null || this.opening) return;

    const opened = this.#opened;
    const refs = await this.#bridge.gitRefs(project.path).catch(() => null);
    if (opened !== this.#opened || refs === null) return;
    const before = this.refs;
    this.refs = refs;
    // That something was fetched does not mean that anything came.
    const moved = (of: GitRefs | null) => JSON.stringify({ ...of, fetchedSeconds: null });
    if (moved(refs) === moved(before)) return;

    // A filter by a branch that is gone would find nothing.
    const known = this.filters.refs.filter((id) => refs.refs.some((ref) => ref.id === id));
    if (known.length < this.filters.refs.length) {
      this.filters = { ...this.filters, refs: known };
      this.#kept[project.path] = this.filters;
    }
    this.#listing = this.#list(Math.max(PAGE, this.commits.length));
    await this.#listing;
  }

  /** Commits are made while a session works, so the log looks again once one stops. */
  async sessionChanged(session: Session): Promise<void> {
    const worked = this.#working[session.id] === true;
    this.#working[session.id] = session.state === 'working';
    if (!worked || session.state === 'working') return;
    if (session.projectPath === this.project?.path) await this.refresh();
  }

  async loadAuthors(): Promise<void> {
    const project = this.project;
    if (project === null || this.authors.length > 0) return;

    const authors = await this.#bridge.gitAuthors(project.path).catch(() => []);
    if (this.project === project) this.authors = authors;
  }

  async findPaths(text: string): Promise<string[]> {
    if (this.project === null || text.trim() === '') return [];

    return this.#bridge.gitPaths(this.project.path, text.trim()).catch(() => []);
  }

  /**
   * Picks a commit: alone, in addition to the others (`add`, or no longer if it is picked
   * already), or with all up to where the selection started (`extend`).
   */
  pick(id: string, how: 'alone' | 'add' | 'extend' = 'alone'): void {
    if (how === 'extend' && this.#anchor !== null) {
      const from = this.commits.findIndex((commit) => commit.id === this.#anchor);
      const to = this.commits.findIndex((commit) => commit.id === id);
      if (from !== -1 && to !== -1) {
        const anchor = this.#anchor;
        const ids = this.commits
          .slice(Math.min(from, to), Math.max(from, to) + 1)
          .map((commit) => commit.id);
        this.#choose(ids, id);
        this.#anchor = anchor;
        return;
      }
    }
    if (how === 'add') {
      const without = this.selected.filter((other) => other !== id);
      const removed = without.length < this.selected.length && without.length > 0;
      this.#choose(removed ? without : [...without, id], id);
      return;
    }
    this.#choose([id], id);
  }

  /**
   * Picks a commit and brings it into sight, however far down it is. Filters that hide it
   * are taken away.
   */
  async jump(id: string): Promise<void> {
    const opened = this.#opened;
    const isThere = () => this.commits.some((commit) => commit.id === id);

    await this.#listing;
    for (let pages = 0; !isThere() && this.more && pages < JUMP_PAGES; pages += 1) {
      await this.loadMore();
      if (opened !== this.#opened) return;
    }
    if (!isThere() && isFiltered(this.filters)) {
      await this.resetFilters();
      for (let pages = 0; !isThere() && this.more && pages < JUMP_PAGES; pages += 1) {
        await this.loadMore();
      }
    }
    if (opened !== this.#opened) return;

    this.pick(id);
    this.wanted = { id };
  }

  #choose(ids: string[], active: string | null): void {
    this.active = active;
    this.#anchor = active;
    this.selected = ids;
    this.closeDiff();
    void this.#loadDetail();
  }

  /** The files that differ in what is picked, or `null` as long as they are not known. */
  get files(): CommitFile[] | null {
    return (this.selected.length > 1 ? this.range : this.detail?.files) ?? null;
  }

  /** The oldest and the newest of the picked commits. */
  #ends(): { oldest: string; newest: string } | null {
    if (this.selected.length === 1) {
      return { oldest: this.selected[0]!, newest: this.selected[0]! };
    }
    // The history stands in the order of Git: what comes later is older.
    const ids = this.commits.map(({ id }) => id).filter((id) => this.selected.includes(id));
    const newest = ids[0];
    const oldest = ids.at(-1);

    return newest === undefined || oldest === undefined ? null : { oldest, newest };
  }

  async #loadDetail(): Promise<void> {
    const picked = ++this.#picked;
    const project = this.project;
    const ends = this.#ends();
    if (project === null || ends === null) {
      this.detail = null;
      this.range = null;
      return;
    }

    const single = this.selected.length === 1;
    if (!single) {
      this.detail = null;
      this.range = undefined;
      const range = await this.#bridge
        .gitRange(project.path, ends.oldest, ends.newest)
        .catch(() => null);
      if (picked === this.#picked) this.range = range;
      return;
    }

    this.range = null;
    this.detail = undefined;
    const detail = await this.#bridge.gitCommit(project.path, ends.newest).catch(() => null);
    if (picked === this.#picked) this.detail = detail;
  }

  /**
   * Shows how a file differs in what is picked, once that is known: it slides in with its
   * content, and the file shown before stays until then.
   */
  async openDiff(file: CommitFile): Promise<void> {
    const project = this.project;
    const ends = this.#ends();
    if (project === null || this.refs === null || ends === null) return;

    const diffed = ++this.#diffed;
    const diff = await this.#bridge
      .gitCommitDiff(
        project.path,
        this.refs.root,
        ends.oldest,
        ends.newest,
        file.path,
        file.before ?? null,
      )
      .catch(() => null);
    if (diffed === this.#diffed) this.open = { file, diff };
  }

  closeDiff(): void {
    this.#diffed += 1;
    this.open = null;
  }
}
