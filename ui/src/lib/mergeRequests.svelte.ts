// The merge requests of a project (spec 0027, O1, O2, L1 to L5, N1 to N3, M1 to M3): the
// list that slides in like the Git log, and the button with its counter in the title bar.
// Search, filters and what waits for the user are the core's; the UI only asks again.

import type {
  ApproveFailure,
  Bridge,
  ForgeError,
  MergeRequestBadge,
  MergeRequestFilter,
  MergeRequestHome,
  MergeRequestList,
  MergeRequestMark,
  MergeRequestNews,
} from './bridge';
import type { Kept } from './kept';
import { MrReviewState } from './mrReview.svelte';

export interface MergeRequestsAround {
  /** Tells of a failure that happened while the list was not looked at (M1). */
  onFailure: (error: ForgeError) => void;
  /** Tower cannot sign in by itself: the settings help (Z3). */
  onNeedsToken: () => void;
  /** Parts of an approve failed (A6); the others are done. */
  onApproveFailed?: (failures: ApproveFailure[]) => void;
  /** "Fetch all" brought something new for the user (N4). */
  onNews?: (projectPath: string, news: MergeRequestNews[]) => void;
}

function isForgeError(value: unknown): value is ForgeError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

function asForgeError(value: unknown): ForgeError {
  return isForgeError(value) ? value : { kind: 'storage', reason: String(value) };
}

export class MergeRequestsState {
  /** The project whose list is shown, `null` while it is closed. */
  project = $state<{ path: string; name: string } | null>(null);
  list = $state<MergeRequestList | null>(null);
  /** What is searched for (L2). */
  text = $state('');
  /** The server is being asked. */
  loading = $state(false);
  /** Why there is no list: Tower is not signed in (M2) or the server failed (M1). */
  error = $state<ForgeError | null>(null);
  /** What the button in the title bar shows, by project; `null` for no GitLab or GitHub. */
  badges = $state<Record<string, MergeRequestBadge | null>>({});
  /** The open merge requests as the Git log marks them, by project (O3, O4). */
  marks = $state<Record<string, MergeRequestMark[]>>({});
  /** The projects whose merge requests a link in the conversation can open in Tower. */
  homes = $state<MergeRequestHome[]>([]);
  /** The review was opened from the Git log: "Back" leads there, not to the list (O5). */
  fromLog = $state(false);

  /** The review of one of them, opened in place of the list (O5). */
  readonly review: MrReviewState;

  readonly #bridge: Bridge;
  readonly #around: MergeRequestsAround;
  #asked = 0;

  constructor(bridge: Bridge, around: MergeRequestsAround, kept?: Kept) {
    this.#bridge = bridge;
    this.#around = around;
    this.review = new MrReviewState(
      bridge,
      kept,
      (error) => around.onFailure(error),
      (failures) => around.onApproveFailed?.(failures),
    );
  }

  /** Opens the review of a merge request of the shown project (L5). */
  async openReview(number: number): Promise<void> {
    if (!this.project) return;
    this.fromLog = false;
    await this.review.open(this.project.path, number);
  }

  /** Shows what a toast told of (N4): one merge request's review, or the list of several. */
  async showNews(projectPath: string, news: MergeRequestNews[]): Promise<void> {
    const project = {
      path: projectPath,
      name: projectPath.split('/').filter(Boolean).at(-1) ?? '',
    };
    const numbers = news
      .map((one) => one.number)
      .filter((number, at, all) => all.indexOf(number) === at);
    await this.show(project);
    if (numbers.length === 1) await this.openReview(numbers[0]!);
  }

  /** Opens a review from its card in the Git log, over the log (O4, O5). */
  async openFromLog(project: { path: string; name: string }, number: number): Promise<void> {
    this.project = project;
    this.list = null;
    this.error = null;
    this.fromLog = true;
    await this.review.open(project.path, number);
  }

  /** Back from the review to where it was opened (O5); the list shows what it fetched. */
  async closeReview(): Promise<void> {
    if (this.fromLog) {
      const path = this.project?.path;
      this.close();
      if (path) void this.loadBadge(path);
      return;
    }
    this.review.close();
    await this.#narrowed(null);
  }

  /** Opens the list of the project (O2). The first time it is fetched (N1). */
  async show(project: { path: string; name: string }): Promise<void> {
    this.project = project;
    this.text = '';
    this.list = null;
    this.error = null;
    await this.#ask(() => this.#bridge.mergeRequests(project.path, null, ''), true);
  }

  close(): void {
    this.review.close();
    this.fromLog = false;
    this.project = null;
    this.list = null;
    this.error = null;
  }

  async search(text: string): Promise<void> {
    this.text = text;
    await this.#narrowed(null);
  }

  /** Changes the filters (L3); the core keeps them for the project. */
  async narrow(changes: Partial<MergeRequestFilter>): Promise<void> {
    if (!this.list) return;
    await this.#narrowed({ ...this.list.filter, ...changes });
  }

  /** Fetches the list anew (N3). */
  async reload(): Promise<void> {
    const project = this.project;
    if (!project) return;
    this.error = null;
    await this.#ask(async () => {
      await this.#bridge.fetchMergeRequests(project.path, false);
      return this.#bridge.mergeRequests(project.path, null, this.text);
    }, true);
  }

  /** "Fetch all" in the Git log ended: the merge requests and their commits come too (N1, N2). */
  async fetched(projectPath: string): Promise<void> {
    if (this.badges[projectPath] == null) return;
    let news: MergeRequestNews[];
    try {
      ({ news } = await this.#bridge.fetchMergeRequests(projectPath, true));
    } catch (error) {
      this.#around.onFailure(asForgeError(error));
      return;
    }
    if (news.length > 0) this.#around.onNews?.(projectPath, news);
    await this.loadBadge(projectPath);
    if (this.project?.path === projectPath) await this.#narrowed(null);
  }

  /** What the button in the title bar and the Git log show for the project (O1, O3). */
  /** Finds out again which projects' merge requests links in the conversation can open. */
  async loadHomes(): Promise<void> {
    try {
      const homes = await this.#bridge.mergeRequestHomes();
      if (JSON.stringify(homes) !== JSON.stringify(this.homes)) this.homes = homes;
    } catch {
      // Without them links stay plain links.
    }
  }

  async loadBadge(projectPath: string): Promise<void> {
    void this.loadHomes();
    const [badge, marks] = await Promise.all([
      this.#bridge.mergeRequestBadge(projectPath),
      this.#bridge.mergeRequestMarks(projectPath),
    ]);
    if (JSON.stringify(this.marks[projectPath]) !== JSON.stringify(marks)) {
      this.marks = { ...this.marks, [projectPath]: marks };
    }
    const known = this.badges[projectPath];
    if (
      known?.waiting !== badge?.waiting ||
      known?.kind !== badge?.kind ||
      !(projectPath in this.badges)
    ) {
      this.badges = { ...this.badges, [projectPath]: badge };
    }
  }

  /** Signs in where the list said Tower is not signed in (M2). */
  async signIn(): Promise<void> {
    const host = this.error && 'host' in this.error ? this.error.host : this.list?.instance.host;
    if (!host) return;
    try {
      await this.#bridge.forgeSignIn(host);
    } catch (error) {
      const failure = asForgeError(error);
      if (failure.kind === 'needsToken') this.#around.onNeedsToken();
      else this.error = failure;
      return;
    }
    await this.reload();
  }

  async #narrowed(filter: MergeRequestFilter | null): Promise<void> {
    const project = this.project;
    if (!project) return;
    await this.#ask(() => this.#bridge.mergeRequests(project.path, filter, this.text), false);
  }

  /** Asks the core; only the newest answer counts. */
  async #ask(question: () => Promise<MergeRequestList>, slow: boolean): Promise<void> {
    const asked = ++this.#asked;
    const projectPath = this.project?.path;
    if (slow) this.loading = true;
    try {
      const list = await question();
      if (asked !== this.#asked || this.project?.path !== projectPath) return;
      this.list = list;
      this.error = null;
    } catch (error) {
      if (asked !== this.#asked) return;
      this.error = asForgeError(error);
    } finally {
      if (asked === this.#asked) this.loading = false;
    }
    if (projectPath) void this.loadBadge(projectPath);
  }
}
