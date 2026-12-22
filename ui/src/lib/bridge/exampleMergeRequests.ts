// The merge requests of the example bridge (spec 0027): one list for the first project,
// narrowed here in a simple way. The real search and filters are the core's.

import type {
  CommitChanges,
  ForgeUser,
  DraftComment,
  ReviewDiscussion,
  MergeRequestMark,
  ReviewDiff,
  MergeRequestFilter,
  MergeRequestList,
  MergeRequestReview,
  MergeRequestRow,
} from '.';
import type { Bridge } from '.';
import example from './generated/example-merge-requests.json';
import exampleReview from './generated/example-merge-request-review.json';
import exampleLog from './generated/example-git-log.json';

/** The project of the example that lives on a GitLab. */
export const EXAMPLE_FORGE_PROJECT = '/home/beispiel/Projekte/claude-code-tower';

const list = example as MergeRequestList;

/** The members of the example project, to pick reviewers from. */
const MEMBERS: ForgeUser[] = [
  { user: 'ada', name: 'Ada Beispiel' },
  { user: 'beispiel', name: 'Erika Beispiel' },
  { user: 'grace', name: 'Grace Muster' },
  { user: 'kai', name: 'Kai Kollege' },
  { user: 'linus', name: 'Linus Probe' },
];

/** A whole file with a few changes between long unchanged stretches (D3). */
function exampleDiff(path: string): string {
  const same = (from: number, count: number, text: (line: number) => string) =>
    Array.from({ length: count }, (_, at) => ` ${text(from + at)}`);
  const lines = [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1,44 +1,48 @@',
    ' use crate::invoice::{Invoice, Position};',
    '-use crate::print::Printer;',
    '+use crate::invoice::pdf::{InvoicePdf, Page};',
    '+use crate::invoice::fonts::HOUSE_FONT;',
    ' ',
    ' /// Lays out an invoice for paper.',
    '-pub fn render(invoice: &Invoice, printer: &mut Printer) {',
    '+pub fn render(invoice: &Invoice) -> InvoicePdf {',
    '+    let mut page = Page::a4(HOUSE_FONT);',
    '     let mut y = TOP;',
    ...same(8, 24, (line) => `    // Abschnitt ${line}: Kopf, Adresse und Datum stehen fest.`),
    '     for position in &invoice.positions {',
    '-        printer.line(y, &position.text);',
    '+        page.line(y, &position.text);',
    '+        page.amount(y, position.total());',
    '         y += LINE;',
    '     }',
    ...same(37, 6, () => '    // Summen folgen unten.'),
    '-    printer.finish();',
    '+    page.finish()',
    ' }',
  ];
  return lines.join('\n');
}

const plain = (parts: { text: string }[]) => parts.map((part) => part.text).join('');

function passes(row: MergeRequestRow, filter: MergeRequestFilter, text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [row.reference, row.title, row.sourceBranch, row.author, row.ticket?.key ?? []]
    .map(plain)
    .join(' ')
    .toLowerCase();
  const scoped =
    filter.scope === 'all' ||
    (filter.scope === 'mine' && row.review.kind === 'author') ||
    (filter.scope === 'reviewer' && ['toReview', 'approved'].includes(row.review.kind));

  return (
    scoped &&
    words.every((word) => all.includes(word)) &&
    (!filter.failedPipeline || row.pipeline === 'failed') &&
    (!filter.hideDrafts || !row.draft) &&
    (filter.label == null || row.labels.includes(filter.label))
  );
}

export function exampleMergeRequests(): Pick<
  Bridge,
  | 'mergeRequestBadge'
  | 'mergeRequests'
  | 'fetchMergeRequests'
  | 'mergeRequestReview'
  | 'mergeRequestDiff'
  | 'mergeRequestCommit'
  | 'setReviewFileSeen'
  | 'saveDraftComment'
  | 'deleteDraftComment'
  | 'sendDraft'
  | 'sendComment'
  | 'replyToDiscussion'
  | 'resolveDiscussion'
  | 'mergeRequestMembers'
  | 'setMergeRequestReviewers'
  | 'approveMergeRequest'
  | 'unapproveMergeRequest'
  | 'mergeRequestMarks'
  | 'mergeRequestHomes'
  | 'jiraAddress'
  | 'setJiraAddress'
> {
  let filter: MergeRequestFilter = list.filter;
  // Each bridge has its own review, so that marks made in one do not show in another.
  const review = structuredClone(exampleReview) as MergeRequestReview;
  let jira: string | null = 'https://jira.beispiel.de';
  let drafted = review.draftComments.length;
  let written = 0;

  /** The review as it is now, counted anew. */
  const current = (): MergeRequestReview => {
    review.openDiscussions = review.discussions.filter(
      ({ discussion }) => discussion.resolvable && !discussion.resolved,
    ).length;
    return { ...review };
  };
  /** A comment as the server would show it after it was sent. */
  const sent = (comment: DraftComment): ReviewDiscussion => {
    written += 1;
    const place = comment.place ?? null;
    return {
      discussion: {
        id: `sent-${written}`,
        resolvable: true,
        resolved: false,
        position: place && {
          path: place.path,
          oldPath: place.oldPath,
          newLine: place.line.newLine,
          oldLine: place.line.oldLine,
          start: place.start,
          head: place.head,
          base: place.base,
        },
        notes: [
          {
            id: `sent-${written}-1`,
            author: { user: review.me ?? 'me', name: 'Erika Beispiel' },
            body: comment.body,
            createdSeconds: Math.floor(Date.now() / 1000),
          },
        ],
      },
      line: place?.line ?? null,
      start: place?.start ?? null,
      outdated: false,
    };
  };

  const narrowed = (): MergeRequestList => ({ ...list, filter });

  return {
    // Signed in at the example's GitLab, where its project lives.
    mergeRequestHomes: async () => [
      {
        projectPath: EXAMPLE_FORGE_PROJECT,
        projectName: 'claude-code-tower',
        kind: 'gitLab',
        host: list.instance.host,
        path: 'beispiel/claude-code-tower',
      },
    ],
    mergeRequestBadge: async (projectPath) =>
      projectPath === EXAMPLE_FORGE_PROJECT
        ? { kind: 'gitLab', waiting: list.waiting.length }
        : null,
    mergeRequests: async (projectPath, wanted, text) => {
      if (projectPath !== EXAMPLE_FORGE_PROJECT) {
        throw { kind: 'unknown', host: projectPath };
      }
      if (wanted) filter = wanted;
      return {
        ...narrowed(),
        waiting: list.waiting.filter((row) => passes(row, filter, text)),
        others: list.others.filter((row) => passes(row, filter, text)),
      };
    },
    fetchMergeRequests: async () => narrowed(),
    mergeRequestReview: async (_projectPath, number) => {
      const row = [...list.waiting, ...list.others].find((known) => known.number === number);
      if (!row) throw { kind: 'server', host: list.instance.host, status: 404, details: '' };
      return number === review.number
        ? review
        : {
            ...review,
            number,
            reference: plain(row.reference),
            title: plain(row.title),
            sourceBranch: plain(row.sourceBranch),
            description: '',
          };
    },
    mergeRequestDiff: async (_projectPath, _base, _head, path): Promise<ReviewDiff> => ({
      diff: {
        diff: exampleDiff(path),
        language: path.endsWith('.rs') ? 'rust' : '',
        image: null,
        missing: false,
        shortened: false,
        compared: true,
        edits: [],
      },
      newLines: [],
    }),
    // Two of the merge requests sit on branches of the example history (O3).
    mergeRequestMarks: async (projectPath): Promise<MergeRequestMark[]> => {
      if (projectPath !== EXAMPLE_FORGE_PROJECT) return [];
      const on = (branch: string) =>
        exampleLog.refs.refs.find((ref) => ref.kind === 'remote' && ref.name === branch)?.commit;
      const rows = [...list.waiting, ...list.others];
      return [
        { number: 482, branch: 'fix/search' },
        { number: 470, branch: 'feature/usage' },
      ].flatMap(({ number, branch }) => {
        const row = rows.find((known) => known.number === number);
        const head = on(branch);
        if (!row || !head) return [];
        return [
          {
            number,
            reference: plain(row.reference),
            title: plain(row.title),
            sourceBranch: branch,
            head,
            pipeline: number === review.number ? review.pipeline : null,
            ticket: row.ticket,
            review: row.review,
            reviewer: row.review.kind === 'toReview' || row.review.kind === 'approved',
            waiting: list.waiting.some((known) => known.number === number),
          },
        ];
      });
    },
    mergeRequestCommit: async (_projectPath, id): Promise<CommitChanges> => ({
      parent: `${id}^`,
      files: review.files.slice(0, 3),
    }),
    setReviewFileSeen: async (_projectPath, number, path, seen) => {
      if (number === review.number) {
        review.files = review.files.map((file) => (file.path === path ? { ...file, seen } : file));
      }
      return review;
    },
    saveDraftComment: async (_projectPath, _number, comment) => {
      const rest = review.draftComments.filter((kept) => kept.comment.id !== comment.id);
      if (comment.body.trim() === '') {
        review.draftComments = rest;
      } else if (rest.length < review.draftComments.length) {
        review.draftComments = review.draftComments.map((kept) =>
          kept.comment.id === comment.id ? { comment, gone: false } : kept,
        );
      } else {
        drafted += 1;
        review.draftComments = [
          ...review.draftComments,
          { comment: { ...comment, id: `d${drafted}` }, gone: false },
        ];
      }
      return current();
    },
    deleteDraftComment: async (_projectPath, _number, id) => {
      review.draftComments = review.draftComments.filter((kept) => kept.comment.id !== id);
      return current();
    },
    sendDraft: async () => {
      const going = review.draftComments.filter((kept) => !kept.gone);
      review.discussions = [...review.discussions, ...going.map((kept) => sent(kept.comment))];
      review.draftComments = review.draftComments.filter((kept) => kept.gone);
      return current();
    },
    sendComment: async (_projectPath, _number, comment) => {
      review.discussions = [...review.discussions, sent(comment)];
      review.draftComments = review.draftComments.filter((kept) => kept.comment.id !== comment.id);
      return current();
    },
    replyToDiscussion: async (_projectPath, _number, id, body) => {
      written += 1;
      review.discussions = review.discussions.map((shown) =>
        shown.discussion.id === id
          ? {
              ...shown,
              discussion: {
                ...shown.discussion,
                notes: [
                  ...shown.discussion.notes,
                  {
                    id: `reply-${written}`,
                    author: { user: review.me ?? 'me', name: 'Erika Beispiel' },
                    body,
                    createdSeconds: Math.floor(Date.now() / 1000),
                  },
                ],
              },
            }
          : shown,
      );
      return current();
    },
    resolveDiscussion: async (_projectPath, _number, id, resolved) => {
      review.discussions = review.discussions.map((shown) =>
        shown.discussion.id === id
          ? { ...shown, discussion: { ...shown.discussion, resolved } }
          : shown,
      );
      return current();
    },
    mergeRequestMembers: async (_projectPath, search): Promise<ForgeUser[]> =>
      MEMBERS.filter((member) =>
        `${member.user} ${member.name ?? ''}`.toLowerCase().includes(search.toLowerCase()),
      ),
    setMergeRequestReviewers: async (_projectPath, _number, reviewers) => {
      review.reviewers = reviewers.map(
        (user) =>
          review.reviewers.find((known) => known.user.user === user) ?? {
            user: MEMBERS.find((member) => member.user === user) ?? { user, name: null },
            approved: false,
          },
      );
      return current();
    },
    approveMergeRequest: async (_projectPath, _number, comment, resolve, withDraft) => {
      if (withDraft) {
        const going = review.draftComments.filter((kept) => !kept.gone);
        review.discussions = [...review.discussions, ...going.map((kept) => sent(kept.comment))];
        review.draftComments = review.draftComments.filter((kept) => kept.gone);
      }
      if (comment.trim() !== '') {
        const said = sent({ id: '', body: comment, place: null });
        said.discussion.resolved = resolve;
        review.discussions = [...review.discussions, said];
      }
      review.approved = true;
      review.reviewers = review.reviewers.map((reviewer) =>
        reviewer.user.user === review.me ? { ...reviewer, approved: true } : reviewer,
      );
      review.review = { kind: 'approved' };
      return { review: current(), failures: [] };
    },
    unapproveMergeRequest: async () => {
      review.approved = false;
      review.reviewers = review.reviewers.map((reviewer) =>
        reviewer.user.user === review.me ? { ...reviewer, approved: false } : reviewer,
      );
      review.review = { kind: 'toReview' };
      return current();
    },
    jiraAddress: async () => jira,
    setJiraAddress: async (address) => {
      jira = address.trim() === '' ? null : address.trim();
    },
  };
}
