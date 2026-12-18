// The review of one merge request (spec 0027, R1 to R4, D1 to D9, C1, C2, O5): overview,
// changes and commits of it. What the review shows is the core's; this holds which tab,
// which file and which way of showing it the user chose.

import type {
  ApproveFailure,
  Bridge,
  ForgeUser,
  CommentPlace,
  CommitChanges,
  DraftComment,
  DraftInReview,
  ForgeError,
  LineRef,
  MergeRequestReview,
  ReviewDiscussion,
  ReviewCommit,
  ReviewDiff,
  ReviewFile,
} from './bridge';
import { fileTree } from './fileTree';
import { KeptSwitch } from './keptSwitch.svelte';
import type { Kept } from './kept';

export type ReviewTab = 'overview' | 'changes' | 'commits';

function asForgeError(value: unknown): ForgeError {
  return typeof value === 'object' && value !== null && 'kind' in value
    ? (value as ForgeError)
    : { kind: 'storage', reason: String(value) };
}

/** The files in the order the tree shows them: generated ones last. */
export function inTreeOrder(files: ReviewFile[]): ReviewFile[] {
  const inTree = (some: ReviewFile[]) =>
    fileTree(some, (file) => file.path).flatMap((row) => (row.kind === 'file' ? [row.file] : []));
  return [
    ...inTree(files.filter((file) => !file.generated)),
    ...inTree(files.filter((file) => file.generated)),
  ];
}

export class MrReviewState {
  /** The merge request whose review is open, `null` while none is. */
  number = $state<number | null>(null);
  projectPath = $state<string | null>(null);
  review = $state<MergeRequestReview | null>(null);
  loading = $state(false);
  error = $state<ForgeError | null>(null);
  tab = $state<ReviewTab>('overview');
  /** The file whose diff is shown (D1). */
  file = $state<ReviewFile | null>(null);
  diff = $state<ReviewDiff | null>(null);
  diffLoading = $state(false);
  /** Changes that only touch blanks are left out (D8). */
  ignoreBlanks = $state(false);
  /** Only what came since the user's last review is compared (D5). */
  sinceReview = $state(false);
  /** The commit whose own changes are shown (C2), `null` for those of the whole MR. */
  commit = $state<ReviewCommit | null>(null);
  commitChanges = $state<CommitChanges | null>(null);
  /** Side by side instead of line below line (D4); kept across a restart. */
  readonly split: KeptSwitch;
  /** Long unchanged stretches are folded (D3); kept across a restart. */
  readonly folded: KeptSwitch;

  /** Something is being written to the server; the buttons that write wait (ADR 0020). */
  writing = $state(false);
  /** Members of the project found for the reviewer picker (A1). */
  members = $state<ForgeUser[]>([]);
  #membersAsked = 0;

  readonly #bridge: Bridge;
  readonly #onFailure: (error: ForgeError) => void;
  #asked = 0;
  #diffAsked = 0;

  readonly #onApproveFailed: (failures: ApproveFailure[]) => void;

  constructor(
    bridge: Bridge,
    kept?: Kept,
    onFailure?: (error: ForgeError) => void,
    onApproveFailed?: (failures: ApproveFailure[]) => void,
  ) {
    this.#bridge = bridge;
    this.#onFailure = onFailure ?? (() => {});
    this.#onApproveFailed = onApproveFailed ?? (() => {});
    this.split = new KeptSwitch('mr-diff-split', true, kept);
    this.folded = new KeptSwitch('mr-diff-folded', true, kept);
  }

  /** The files the changes list: of the commit, since the review, or all, in tree order. */
  get listed(): ReviewFile[] {
    if (this.commit) return inTreeOrder(this.commitChanges?.files ?? []);
    const files = this.review?.files ?? [];
    return inTreeOrder(this.sinceReview ? files.filter((file) => file.newSinceReview) : files);
  }

  /** How many of the files of the MR are seen (R3). */
  get seenCount(): number {
    return this.review?.files.filter((file) => file.seen).length ?? 0;
  }

  /** Comments can be written at lines: the changes of the whole MR are shown (K1). */
  get commentable(): boolean {
    return !this.commit && !this.sinceReview && this.review?.base != null;
  }

  /** The discussions at lines of the shown file (I1), outdated ones included (I4). */
  get fileDiscussions(): ReviewDiscussion[] {
    const file = this.file;
    if (!file || !this.commentable) return [];
    return (this.review?.discussions ?? []).filter(
      ({ discussion }) => discussion.position?.path === file.path,
    );
  }

  /** The comments of the draft at lines of the shown file (K5). */
  get fileDraft(): DraftInReview[] {
    const file = this.file;
    if (!file || !this.commentable) return [];
    return (this.review?.draftComments ?? []).filter(
      (kept) => kept.comment.place?.path === file.path,
    );
  }

  /** The discussions about the MR as a whole (I3). */
  get generalDiscussions(): ReviewDiscussion[] {
    return (this.review?.discussions ?? []).filter(({ discussion }) => !discussion.position);
  }

  /** Where a comment on these lines of the shown file stands. */
  placeFor(line: LineRef, start: LineRef | null): CommentPlace | null {
    const { review, file } = this;
    if (!review || review.base == null || !file || !this.commentable) return null;
    return {
      path: file.path,
      oldPath: file.oldPath ?? file.path,
      line,
      start,
      base: review.base,
      head: review.head,
    };
  }

  /** Puts a comment into the draft or changes it there (K3, K4). */
  async saveDraft(comment: DraftComment): Promise<boolean> {
    return this.#write((path, number) => this.#bridge.saveDraftComment(path, number, comment));
  }

  async deleteDraft(id: string): Promise<boolean> {
    return this.#write((path, number) => this.#bridge.deleteDraftComment(path, number, id));
  }

  /** Sends all comments of the draft together (K3). */
  async sendDraft(): Promise<boolean> {
    return this.#write((path, number) => this.#bridge.sendDraft(path, number));
  }

  /** Sends one comment at once (K3). */
  async sendComment(comment: DraftComment): Promise<boolean> {
    return this.#write((path, number) => this.#bridge.sendComment(path, number, comment));
  }

  /** Answers in a discussion at once (I2). */
  async reply(discussion: string, body: string): Promise<boolean> {
    return this.#write((path, number) =>
      this.#bridge.replyToDiscussion(path, number, discussion, body),
    );
  }

  async resolve(discussion: string, resolved: boolean): Promise<boolean> {
    return this.#write((path, number) =>
      this.#bridge.resolveDiscussion(path, number, discussion, resolved),
    );
  }

  /** Whether the user is among the reviewers (A2). */
  get isReviewer(): boolean {
    const me = this.review?.me;
    return me != null && (this.review?.reviewers ?? []).some((known) => known.user.user === me);
  }

  /** Looks for members of the project to pick as reviewers (A1). */
  async searchMembers(text: string): Promise<void> {
    const projectPath = this.projectPath;
    if (projectPath === null) return;
    const asked = ++this.#membersAsked;
    try {
      const found = await this.#bridge.mergeRequestMembers(projectPath, text);
      if (asked === this.#membersAsked) this.members = found;
    } catch (error) {
      if (asked === this.#membersAsked) this.#onFailure(asForgeError(error));
    }
  }

  /** Makes these users the reviewers (A1). */
  async setReviewers(reviewers: string[]): Promise<boolean> {
    return this.#write((path, number) =>
      this.#bridge.setMergeRequestReviewers(path, number, reviewers),
    );
  }

  /** Adds the user to the reviewers (A2). */
  async addMe(): Promise<boolean> {
    const review = this.review;
    if (!review?.me) return false;
    return this.setReviewers([...review.reviewers.map((known) => known.user.user), review.me]);
  }

  /** Approves (A4); the parts that failed are told (A6). */
  async approve(comment: string, resolve: boolean, withDraft: boolean): Promise<boolean> {
    let failures: ApproveFailure[] = [];
    const done = await this.#write(async (path, number) => {
      const result = await this.#bridge.approveMergeRequest(
        path,
        number,
        comment,
        resolve,
        withDraft,
      );
      failures = result.failures;
      return result.review;
    });
    if (failures.length > 0) this.#onApproveFailed(failures);
    return done && failures.length === 0;
  }

  /** Takes the user's approve back (A5). */
  async unapprove(): Promise<boolean> {
    return this.#write((path, number) => this.#bridge.unapproveMergeRequest(path, number));
  }

  /** Runs a change of the review; a failure is told in a toast (M1) and changes nothing. */
  async #write(
    change: (projectPath: string, number: number) => Promise<MergeRequestReview>,
  ): Promise<boolean> {
    const { projectPath, number } = this;
    if (projectPath === null || number === null) return false;
    this.writing = true;
    try {
      const review = await change(projectPath, number);
      if (this.number === number) this.review = review;
      return true;
    } catch (error) {
      this.#onFailure(asForgeError(error));
      return false;
    } finally {
      this.writing = false;
    }
  }

  /** Opens the review in place of the list (O5). The first time it is fetched (N1). */
  async open(projectPath: string, number: number): Promise<void> {
    this.projectPath = projectPath;
    this.number = number;
    this.review = null;
    this.error = null;
    this.tab = 'overview';
    this.file = null;
    this.diff = null;
    this.commit = null;
    this.commitChanges = null;
    await this.#load(() => this.#bridge.mergeRequestReview(projectPath, number));
    // With new commits since the review, the changes start at what is new (D5).
    const loaded = this.review as MergeRequestReview | null;
    this.sinceReview = loaded?.reviewedHead != null;
  }

  close(): void {
    this.number = null;
    this.projectPath = null;
    this.review = null;
    this.error = null;
    this.file = null;
    this.diff = null;
    this.commit = null;
    this.commitChanges = null;
  }

  /** Fetches the merge request anew (N3). */
  async reload(): Promise<void> {
    const { projectPath, number } = this;
    if (projectPath === null || number === null) return;
    await this.#load(async () => {
      await this.#bridge.fetchMergeRequests(projectPath, false);
      return this.#bridge.mergeRequestReview(projectPath, number);
    });
  }

  showTab(tab: ReviewTab): void {
    this.tab = tab;
    if (tab === 'changes' && this.file === null) {
      const first = this.listed[0];
      if (first) void this.pick(first);
    }
  }

  /** Shows the diff of a file (D2). */
  async pick(file: ReviewFile): Promise<void> {
    this.tab = 'changes';
    this.file = file;
    await this.#loadDiff();
  }

  /** The next or the previous file (D7: `J`, `K`). */
  async step(by: 1 | -1): Promise<void> {
    const files = this.listed;
    if (files.length === 0) return;
    const at = files.findIndex((file) => file.path === this.file?.path);
    const next = files[Math.min(files.length - 1, Math.max(0, at + by))];
    if (next && next.path !== this.file?.path) await this.pick(next);
  }

  async toggleBlanks(): Promise<void> {
    this.ignoreBlanks = !this.ignoreBlanks;
    await this.#loadDiff();
  }

  /** Everything or only what came since the review (D5). */
  async compareSinceReview(since: boolean): Promise<void> {
    this.sinceReview = since && this.review?.reviewedHead != null;
    await this.#repick();
  }

  /** Shows the changes of one commit (C2), or with `null` those of the whole MR again. */
  async showCommit(commit: ReviewCommit | null): Promise<void> {
    const projectPath = this.projectPath;
    this.commit = commit;
    this.commitChanges = null;
    this.tab = 'changes';
    if (commit && projectPath !== null) {
      const changes = await this.#bridge.mergeRequestCommit(projectPath, commit.id);
      if (this.commit?.id !== commit.id) return;
      this.commitChanges = changes;
    }
    await this.#repick();
  }

  /** Marks a file as seen or not (D6). */
  async markSeen(file: ReviewFile, seen: boolean): Promise<void> {
    const { projectPath, number } = this;
    if (projectPath === null || number === null) return;
    const review = await this.#bridge.setReviewFileSeen(projectPath, number, file.path, seen);
    if (this.number !== number) return;
    this.review = review;
    if (this.file?.path === file.path && !this.commit) {
      this.file = review.files.find((known) => known.path === file.path) ?? this.file;
    }
  }

  /** `G` (D7): the shown file is seen, and the next one not seen yet comes. */
  async seeAndGoOn(): Promise<void> {
    const file = this.file;
    if (!file || this.commit) return;
    await this.markSeen(file, true);
    const files = this.listed;
    const at = files.findIndex((known) => known.path === file.path);
    const next = [...files.slice(at + 1), ...files.slice(0, at)].find((known) => !known.seen);
    if (next) await this.pick(next);
  }

  /** The picked file again if it is still listed, otherwise the first one. */
  async #repick(): Promise<void> {
    const files = this.listed;
    const file = files.find((known) => known.path === this.file?.path) ?? files[0] ?? null;
    this.file = file;
    await this.#loadDiff();
  }

  /** What the diff compares: the commit with its parent, the reviewed head or the base. */
  #states(): { base: string; head: string; reviewed: string | null } | null {
    const review = this.review;
    if (!review || review.base == null) return null;
    if (this.commit) {
      const parent = this.commitChanges?.parent;
      return parent ? { base: parent, head: this.commit.id, reviewed: null } : null;
    }
    if (this.sinceReview && review.reviewedHead != null) {
      return { base: review.reviewedHead, head: review.head, reviewed: null };
    }
    return { base: review.base, head: review.head, reviewed: review.reviewedHead ?? null };
  }

  async #loadDiff(): Promise<void> {
    const { file, projectPath } = this;
    const states = this.#states();
    if (!file || projectPath === null || !states) {
      this.diff = null;
      return;
    }
    const asked = ++this.#diffAsked;
    this.diffLoading = true;
    try {
      const diff = await this.#bridge.mergeRequestDiff(
        projectPath,
        states.base,
        states.head,
        file.path,
        file.oldPath ?? null,
        this.ignoreBlanks,
        states.reviewed,
      );
      if (asked === this.#diffAsked) this.diff = diff;
    } finally {
      if (asked === this.#diffAsked) this.diffLoading = false;
    }
  }

  async #load(question: () => Promise<MergeRequestReview>): Promise<void> {
    const asked = ++this.#asked;
    const number = this.number;
    this.loading = true;
    try {
      const review = await question();
      if (asked !== this.#asked || this.number !== number) return;
      this.review = review;
      this.error = null;
      if (this.file) await this.#repick();
    } catch (error) {
      if (asked !== this.#asked) return;
      this.error = asForgeError(error);
    } finally {
      if (asked === this.#asked) this.loading = false;
    }
  }
}
