import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnswerText from './AnswerText.svelte';
import { createExampleBridge, type MergeRequestHome } from './bridge';
import { createTranslate } from './i18n';
import { findMergeRequest, MERGE_REQUEST_LINKS, type MergeRequestLinks } from './mergeRequestLinks';

const gitlab: MergeRequestHome = {
  projectPath: '/work/document-service',
  projectName: 'document-service',
  kind: 'gitLab',
  host: 'git2.fastbill.com',
  path: 'fastbill/document-service',
};
const github: MergeRequestHome = {
  projectPath: '/work/tower',
  projectName: 'tower',
  kind: 'gitHub',
  host: 'github.com',
  path: 'beispiel/tower',
};
const homes = [gitlab, github];

describe('findMergeRequest', () => {
  it('finds a merge request of GitLab and a pull request of GitHub', () => {
    expect(
      findMergeRequest(
        'https://git2.fastbill.com/fastbill/document-service/-/merge_requests/123',
        homes,
      ),
    ).toEqual({ home: gitlab, number: 123 });
    expect(findMergeRequest('https://github.com/beispiel/tower/pull/7/files', homes)).toEqual({
      home: github,
      number: 7,
    });
  });

  it('does not mind what follows the number', () => {
    for (const end of ['/diffs', '#note_12', '?tab=commits', '/']) {
      expect(
        findMergeRequest(
          `https://git2.fastbill.com/fastbill/document-service/-/merge_requests/123${end}`,
          homes,
        )?.number,
      ).toBe(123);
    }
  });

  it('leaves links to other projects, other hosts and other pages alone', () => {
    for (const href of [
      'https://git2.fastbill.com/fastbill/billing/-/merge_requests/123',
      'https://gitlab.com/fastbill/document-service/-/merge_requests/123',
      'https://git2.fastbill.com/fastbill/document-service/-/issues/123',
      'https://git2.fastbill.com/fastbill/document-service/-/merge_requests/12a',
      'https://git2.fastbill.com/fastbill/document-service-old/-/merge_requests/1',
      'file:///work/document-service',
      'kein link',
    ]) {
      expect(findMergeRequest(href, homes)).toBeNull();
    }
  });
});

describe('a link to a merge request in an answer', () => {
  async function show(text: string) {
    const open = vi.fn();
    const links: MergeRequestLinks = {
      find: (href) => findMergeRequest(href, homes),
      open,
      label: ({ number }) => `!${number} in Tower öffnen`,
    };
    const shell = await createExampleBridge().loadAppShell();
    render(AnswerText, {
      props: { text, t: createTranslate(shell.texts) },
      context: new Map([[MERGE_REQUEST_LINKS, links]]),
    });
    return open;
  }

  it('gets a button beside it that opens the review in Tower', async () => {
    const open = await show(
      'Der MR https://git2.fastbill.com/fastbill/document-service/-/merge_requests/123 ist offen.',
    );

    await fireEvent.click(screen.getByRole('button', { name: '!123 in Tower öffnen' }));

    expect(open).toHaveBeenCalledWith({ home: gitlab, number: 123 });
  });

  it('stays a plain link where Tower cannot review the merge request', async () => {
    await show('Siehe https://gitlab.com/fremd/projekt/-/merge_requests/5');

    expect(screen.queryByRole('button')).toBeNull();
  });
});
