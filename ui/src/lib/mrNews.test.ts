import { describe, expect, it } from 'vitest';
import { createExampleBridge, type MergeRequestNews } from './bridge';
import { createTranslate } from './i18n';
import { mergeRequestNewsText } from './mrNews';

const pdf = (what: MergeRequestNews['what']): MergeRequestNews => ({
  number: 482,
  reference: '!482',
  title: 'PDF',
  what,
});

describe('mergeRequestNewsText', () => {
  it('names one merge request with all that is new in it', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

    expect(
      mergeRequestNewsText(t, [pdf({ kind: 'newCommits' }), pdf({ kind: 'newReplies', count: 2 })]),
    ).toBe('!482 PDF: neue Commits, 2 neue Antworten');
  });

  it('counts several merge requests', async () => {
    const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

    expect(
      mergeRequestNewsText(t, [
        pdf({ kind: 'pipelineFailed' }),
        { ...pdf({ kind: 'newCommits' }), number: 470, reference: '!470' },
      ]),
    ).toBe('Neues in 2 Merge Requests: !482, !470');
  });
});
