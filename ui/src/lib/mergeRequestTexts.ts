// How a merge request is put into words where it is only named, not reviewed: the state of
// its pipeline and where the user's own review of it stands.
import type { MyReview, PipelineState, TextKey } from './bridge';
import type { Translate } from './i18n';

export const PIPELINE_TEXTS: Record<PipelineState, TextKey> = {
  pending: 'mr.pipeline.pending',
  running: 'mr.pipeline.running',
  success: 'mr.pipeline.success',
  failed: 'mr.pipeline.failed',
  canceled: 'mr.pipeline.canceled',
  skipped: 'mr.pipeline.skipped',
  manual: 'mr.pipeline.manual',
};

/** Where the user's review stands, or `null` if there is nothing to say. */
export function reviewText(review: MyReview, t: Translate): string | null {
  switch (review.kind) {
    case 'toReview':
      return t('mr.review.to_review');
    case 'approved':
      return t('mr.review.approved');
    case 'author':
      return t('mr.review.author');
    case 'newCommits':
      return t('mr.review.new_commits', { count: `${review.count}` });
    case 'newReplies':
      return t('mr.review.new_replies', { count: `${review.count}` });
    default:
      return null;
  }
}
