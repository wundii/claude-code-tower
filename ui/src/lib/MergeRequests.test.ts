import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge, type Bridge, type ForgeError } from './bridge';
import { EXAMPLE_FORGE_PROJECT } from './bridge/exampleMergeRequests';
import { createTranslate } from './i18n';
import MergeRequests from './MergeRequests.svelte';
import { MergeRequestsState } from './mergeRequests.svelte';

async function show(bridge: Bridge = createExampleBridge()) {
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const around = { onFailure: vi.fn(), onNeedsToken: vi.fn(), onApproveFailed: vi.fn() };
  const requests = new MergeRequestsState(bridge, around);
  await requests.show({ path: EXAMPLE_FORGE_PROJECT, name: 'claude-code-tower' });
  render(MergeRequests, { props: { requests, locale: 'de', t } });

  return { t, requests, around };
}

const titles = () =>
  screen.queryAllByRole('button').flatMap((button) => {
    const title = button.querySelector('.title');
    return title ? [title.textContent] : [];
  });

describe('MergeRequests', () => {
  it('shows those waiting for the user first, then the others', async () => {
    const { t } = await show();

    expect(screen.getByRole('heading', { name: t('mr.group.waiting') + ' 2' })).toBeTruthy();
    expect(titles()).toEqual([
      'FB-1234: Rechnungen als PDF exportieren',
      'Abhängigkeiten aktualisieren',
      'FB-1198: Suche über alle Sessions',
      'Draft: Neues Theme für die Projektübersicht',
      'FB-1150: Usage-Balken färbt sich ab 80 Prozent',
    ]);
    expect(screen.getAllByText(t('mr.review.to_review'))).toHaveLength(2);
    expect(screen.getByText('!482')).toBeTruthy();
  });

  it('searches and narrows', async () => {
    const { t } = await show();

    await fireEvent.input(screen.getByRole('searchbox', { name: t('mr.search') }), {
      target: { value: 'suche' },
    });
    await waitFor(() => expect(titles()).toEqual(['FB-1198: Suche über alle Sessions']));

    await fireEvent.input(screen.getByRole('searchbox', { name: t('mr.search') }), {
      target: { value: '' },
    });
    const scopes = within(screen.getByRole('radiogroup', { name: t('mr.scope.label') }));
    await fireEvent.click(scopes.getByRole('radio', { name: t('mr.scope.mine') }));
    await waitFor(() =>
      expect(titles()).toEqual(['FB-1150: Usage-Balken färbt sich ab 80 Prozent']),
    );

    await fireEvent.click(scopes.getByRole('radio', { name: t('mr.scope.all') }));
    await fireEvent.click(screen.getByRole('button', { name: t('mr.filter.failed') }));
    await waitFor(() => expect(titles()).toEqual(['FB-1198: Suche über alle Sessions']));
  });

  it('picks a merge request with the arrows', async () => {
    await show();

    screen.getByText('FB-1234: Rechnungen als PDF exportieren').closest('button')!.focus();
    await fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.id).toBe('mr-468');
  });

  it('opens the review in place of the list, and Back returns to it', async () => {
    const { t, requests } = await show();

    await fireEvent.click(screen.getByText('FB-1234: Rechnungen als PDF exportieren'));

    const review = await screen.findByRole('region', {
      name: '!482 FB-1234: Rechnungen als PDF exportieren',
    });
    expect(within(review).getByText(/Rechnungen lassen sich jetzt als PDF/)).toBeTruthy();
    expect(within(review).getByText('Kai Kollege (@kai)')).toBeTruthy();
    expect(screen.queryByRole('searchbox', { name: t('mr.search') })).toBeNull();

    await fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(requests.review.number).toBeNull());
    expect(requests.project).not.toBeNull();
    expect(await screen.findByRole('searchbox', { name: t('mr.search') })).toBeTruthy();
  });

  it('shows the changes as a tree with the diff of the picked file', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);

    await fireEvent.click(screen.getByRole('button', { name: new RegExp(t('mr.tab.changes')) }));

    const files = within(screen.getByRole('list', { name: t('mr.changes.files') }));
    await waitFor(() => expect(requests.review.file?.path).toBe('docs/old-print.md'));
    expect(files.queryByText('Cargo.lock')).toBeNull();
    expect(await screen.findByText(t('diff.folded', { count: '20' }))).toBeTruthy();

    await fireEvent.keyDown(document, { key: 'j' });
    await waitFor(() => expect(requests.review.file?.path).toBe('src/invoice/fonts.rs'));

    await fireEvent.click(screen.getByRole('button', { name: t('diff.folded', { count: '20' }) }));
    expect(screen.queryByText(t('diff.folded', { count: '20' }))).toBeNull();

    await fireEvent.click(
      files.getByRole('button', { name: t('mr.changes.generated', { count: '1' }) }),
    );
    expect(files.getByText('Cargo.lock')).toBeTruthy();
  });

  it('walks the marked file of the tree with the arrow keys', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    await fireEvent.click(screen.getByRole('button', { name: new RegExp(t('mr.tab.changes')) }));
    await waitFor(() => expect(requests.review.file?.path).toBe('docs/old-print.md'));

    const marked = () =>
      screen
        .getByRole('list', { name: t('mr.changes.files') })
        .querySelector<HTMLElement>('[aria-current="true"]')!;
    marked().focus();

    await fireEvent.keyDown(marked(), { key: 'ArrowDown' });
    await waitFor(() => expect(requests.review.file?.path).toBe('src/invoice/fonts.rs'));
    await waitFor(() => expect(document.activeElement).toBe(marked()));

    await fireEvent.keyDown(marked(), { key: 'ArrowUp' });
    await waitFor(() => expect(requests.review.file?.path).toBe('docs/old-print.md'));
  });

  it('says where Tower is not signed in and offers to sign in', async () => {
    const bridge = createExampleBridge();
    bridge.mergeRequests = async () => {
      throw { kind: 'needsToken', host: 'gitlab.beispiel.de', page: '' } satisfies ForgeError;
    };
    const { t } = await show(bridge);

    expect(screen.getByText(t('mr.signed_out', { host: 'gitlab.beispiel.de' }))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('mr.sign_in') })).toBeTruthy();
  });

  it('closes with Escape', async () => {
    const { requests } = await show();

    await fireEvent.keyDown(document, { key: 'Escape' });

    expect(requests.project).toBeNull();
  });

  it('marks files as seen and counts them in the overview', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);

    const side = await screen.findByRole('complementary', { name: t('mr.overview.files') });
    expect(within(side).getByText(t('mr.seen_progress', { seen: '2', total: '9' }))).toBeTruthy();

    await fireEvent.click(
      within(side).getByRole('checkbox', {
        name: t('mr.seen_file', { path: 'src/invoice/fonts.rs' }),
      }),
    );

    await waitFor(() =>
      expect(within(side).getByText(t('mr.seen_progress', { seen: '3', total: '9' }))).toBeTruthy(),
    );
  });

  it('G marks the shown file as seen and goes on to the next one not seen', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    await fireEvent.click(screen.getByRole('button', { name: new RegExp(t('mr.tab.changes')) }));
    await waitFor(() => expect(requests.review.file?.path).toBe('docs/old-print.md'));

    await fireEvent.keyDown(document, { key: 'g' });

    await waitFor(() => expect(requests.review.file?.path).toBe('src/invoice/fonts.rs'));
    expect(
      requests.review.review?.files.find((file) => file.path === 'docs/old-print.md')?.seen,
    ).toBe(true);
  });

  it('shows the changes of a single commit', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    await fireEvent.click(screen.getByRole('button', { name: new RegExp(t('mr.tab.commits')) }));

    await fireEvent.click(screen.getByRole('button', { name: /Tests für Umlaute im PDF/ }));

    expect(
      await screen.findByText(
        t('mr.commit.showing', { id: 'c3a1f0e', subject: 'Tests für Umlaute im PDF' }),
      ),
    ).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: t('mr.commit.all') }));
    await waitFor(() => expect(requests.review.commit).toBeNull());
  });

  it('tells of what "fetch all" brought and shows it', async () => {
    const bridge = createExampleBridge();
    const fetchedList = await bridge.fetchMergeRequests(EXAMPLE_FORGE_PROJECT, false);
    bridge.fetchMergeRequests = async () => ({
      ...fetchedList,
      news: [{ number: 482, reference: '!482', title: 'PDF', what: { kind: 'newCommits' } }],
    });
    const onNews = vi.fn();
    const requests = new MergeRequestsState(bridge, {
      onFailure: vi.fn(),
      onNeedsToken: vi.fn(),
      onNews,
    });
    await requests.loadBadge(EXAMPLE_FORGE_PROJECT);

    await requests.fetched(EXAMPLE_FORGE_PROJECT);
    expect(onNews).toHaveBeenCalledWith(EXAMPLE_FORGE_PROJECT, [
      expect.objectContaining({ number: 482 }),
    ]);

    await requests.showNews(EXAMPLE_FORGE_PROJECT, onNews.mock.calls[0]![1]);
    expect(requests.project?.name).toBe('claude-code-tower');
    expect(requests.review.number).toBe(482);
  });

  it('writes a comment at a line into the draft and sends the draft', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    await requests.review.pick(
      requests.review.review!.files.find((file) => file.path === 'src/invoice/render.rs')!,
    );

    // A line number opens the field under the line (K1).
    await fireEvent.click(
      await screen.findByRole('button', { name: t('diff.comment_line', { line: '8' }) }),
      { detail: 0 },
    );
    const field = await screen.findByRole('textbox', { name: t('mr.comment.field') });
    await fireEvent.input(field, { target: { value: 'Warum `TOP`?' } });
    await fireEvent.click(screen.getByRole('button', { name: t('mr.comment.to_draft') }));

    expect(await screen.findByText(t('mr.unsent.count', { count: '2' }))).toBeTruthy();
    expect(screen.getAllByRole('article', { name: t('mr.unsent.label') })).toHaveLength(2);

    await fireEvent.click(screen.getByRole('button', { name: t('mr.unsent.send') }));

    await waitFor(() =>
      expect(screen.queryByText(t('mr.unsent.count', { count: '2' }))).toBeNull(),
    );
    expect(screen.queryAllByRole('article', { name: t('mr.unsent.label') })).toHaveLength(0);
    // The comment of the example draft and the new one stand as discussions now.
    expect(
      screen.getAllByRole('article', {
        name: t('mr.discussion.label', { name: 'Erika Beispiel' }),
      }),
    ).toHaveLength(2);
  });

  it('shows discussions at their lines, done ones folded', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    await requests.review.pick(
      requests.review.review!.files.find((file) => file.path === 'src/invoice/render.rs')!,
    );

    expect(await screen.findByText('Brauchen wir hier wirklich eine eigene Schrift?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('mr.discussion.reopen') })).toBeNull();
    const folded = screen.getByRole('button', { name: new RegExp(t('mr.discussion.resolved')) });

    await fireEvent.click(folded);

    expect(screen.getByRole('button', { name: t('mr.discussion.reopen') })).toBeTruthy();
  });

  it('answers in a discussion about the whole and marks it as done', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);
    const talk = within(await screen.findByRole('region', { name: t('mr.talk.title') }));
    const discussion = within(
      talk.getByRole('article', { name: t('mr.discussion.label', { name: '@grace' }) }),
    );

    await fireEvent.click(discussion.getByRole('button', { name: t('mr.comment.reply') }));
    await fireEvent.input(discussion.getByRole('textbox', { name: t('mr.comment.reply_field') }), {
      target: { value: 'Stimmt, heißt jetzt render.' },
    });
    await fireEvent.click(discussion.getByRole('button', { name: t('mr.comment.reply') }));
    expect(await talk.findByText('Stimmt, heißt jetzt render.')).toBeTruthy();

    await fireEvent.click(talk.getByRole('button', { name: t('mr.discussion.resolve') }));
    expect(
      await talk.findByRole('button', { name: new RegExp(t('mr.discussion.resolved')) }),
    ).toBeTruthy();
  });

  it('tells in a toast when the server refuses a comment', async () => {
    const bridge = createExampleBridge();
    const refused: ForgeError = {
      kind: 'server',
      host: 'git.example.com',
      status: 403,
      details: 'no',
    };
    bridge.sendDraft = async () => {
      throw refused;
    };
    const { t, requests, around } = await show(bridge);
    await requests.openReview(482);

    await fireEvent.click(await screen.findByRole('button', { name: t('mr.unsent.send') }));

    await waitFor(() => expect(around.onFailure).toHaveBeenCalledWith(refused));
    expect(screen.getByText(t('mr.unsent.count_one'))).toBeTruthy();
  });

  it('approves from a dialog with a comment and the draft', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);

    await fireEvent.click(await screen.findByRole('button', { name: t('mr.approve_open') }));
    const dialog = within(
      screen.getByRole('dialog', { name: t('mr.approve_dialog.title', { reference: '!482' }) }),
    );
    await fireEvent.input(dialog.getByRole('textbox'), { target: { value: 'Passt so.' } });
    expect(
      (
        dialog.getByRole('checkbox', {
          name: t('mr.approve_dialog.draft', { count: '1' }),
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    await fireEvent.click(dialog.getByRole('button', { name: t('mr.approve_dialog.confirm') }));

    expect(await screen.findByRole('button', { name: t('mr.unapprove') })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(t('mr.unsent.count_one'))).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: t('mr.unapprove') }));
    expect(await screen.findByRole('button', { name: t('mr.approve_open') })).toBeTruthy();
  });

  it('tells which part of an approve failed', async () => {
    const bridge = createExampleBridge();
    const refused: ForgeError = {
      kind: 'server',
      host: 'git.example.com',
      status: 401,
      details: '',
    };
    const review = await bridge.mergeRequestReview(EXAMPLE_FORGE_PROJECT, 482);
    bridge.approveMergeRequest = async () => ({
      review,
      failures: [{ step: 'approve', error: refused }],
    });
    const { t, requests, around } = await show(bridge);
    await requests.openReview(482);

    await fireEvent.click(await screen.findByRole('button', { name: t('mr.approve_open') }));
    await fireEvent.click(screen.getByRole('button', { name: t('mr.approve_dialog.confirm') }));

    await waitFor(() =>
      expect(around.onApproveFailed).toHaveBeenCalledWith([{ step: 'approve', error: refused }]),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('adds and removes reviewers', async () => {
    const { t, requests } = await show();
    await requests.openReview(482);

    await fireEvent.click(await screen.findByRole('button', { name: t('mr.reviewers.edit') }));
    const dialog = within(
      screen.getByRole('dialog', { name: t('mr.reviewers.title', { reference: '!482' }) }),
    );
    await fireEvent.input(dialog.getByRole('searchbox'), { target: { value: 'lin' } });
    await fireEvent.click(
      await dialog.findByRole('button', {
        name: t('mr.reviewers.add', { name: 'Linus Probe (@linus)' }),
      }),
    );
    await waitFor(() =>
      expect(requests.review.review?.reviewers.map((reviewer) => reviewer.user.user)).toEqual([
        'beispiel',
        'grace',
        'linus',
      ]),
    );

    await fireEvent.click(
      dialog.getByRole('button', {
        name: t('mr.reviewers.remove', { name: 'Grace Muster (@grace)' }),
      }),
    );
    await waitFor(() =>
      expect(requests.review.review?.reviewers.map((reviewer) => reviewer.user.user)).toEqual([
        'beispiel',
        'linus',
      ]),
    );
  });
});
