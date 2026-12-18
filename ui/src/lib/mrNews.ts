// The wording of a toast that tells what "fetch all" brought for the user (spec 0027, N4).

import type { MergeRequestNews } from './bridge';
import type { Translate } from './i18n';

function whatText(t: Translate, news: MergeRequestNews): string {
  switch (news.what.kind) {
    case 'newCommits':
      return t('mr.news.new_commits');
    case 'newReplies':
      return t('mr.news.new_replies', { count: `${news.what.count}` });
    case 'pipelineFailed':
      return t('mr.news.pipeline_failed');
  }
}

/** One sentence for all news: one merge request with what is new, or several by number. */
export function mergeRequestNewsText(t: Translate, news: MergeRequestNews[]): string {
  const references = [...new Set(news.map((one) => one.reference))];
  if (references.length === 1) {
    const first = news[0]!;
    return t('mr.news.one', {
      reference: first.reference,
      title: first.title,
      what: news.map((one) => whatText(t, one)).join(', '),
    });
  }
  return t('mr.news.several', {
    count: `${references.length}`,
    references: references.join(', '),
  });
}
