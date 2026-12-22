import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';
import type { StartNews } from './startNews';
import StartPage from './StartPage.svelte';

const t = createTranslate((await createExampleBridge().loadAppShell()).texts);

const NEWS: StartNews[] = [
  {
    id: 'plugin:a',
    tone: 'action',
    word: 'PLUGINS: 1 NEU',
    title: 'a 1.0.0 → 1.1.0',
    detail: 'claude plugin update a',
    code: true,
    action: { kind: 'copy', command: 'claude plugin update a' },
  },
  { id: 'limit', tone: 'tight', word: 'LIMIT 86 %', title: 'Limit', detail: 'bald' },
  {
    id: 'mr:/a',
    tone: 'action',
    word: 'MRS WARTEN: 2',
    title: 'projekt',
    detail: 'warten',
    action: { kind: 'mergeRequests', path: '/a' },
  },
  {
    id: 'update',
    tone: 'info',
    word: 'UPDATE 1',
    title: 'Neu',
    detail: 'alt',
    action: { kind: 'update' },
  },
];

function show(news: StartNews[]) {
  const onMergeRequests = vi.fn();
  const onUpdate = vi.fn();
  const onClaudeUpdate = vi.fn();
  const shown = render(StartPage, {
    props: { news, t, onMergeRequests, onUpdate, onClaudeUpdate },
  });
  return { ...shown, onMergeRequests, onUpdate, onClaudeUpdate };
}

describe('StartPage', () => {
  it('asks where to go and stays calm when there is nothing to report', () => {
    const { container } = show([]);

    expect(screen.getByRole('heading', { name: t('console.empty.title') })).toBeTruthy();
    expect(screen.getByText(t('console.empty.hint'))).toBeTruthy();
    expect(container.querySelector('.board')).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.getByText(t('console.fresh.title'))).toBeTruthy();
  });

  it('lists what there is to report, with a button only where something can be done', () => {
    show(NEWS);

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('copies the command of a plugin and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    show(NEWS);

    await fireEvent.click(screen.getByRole('button', { name: t('console.code.copy') }));

    expect(writeText).toHaveBeenCalledWith('claude plugin update a');
    expect(await screen.findByRole('button', { name: t('console.code.copied') })).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('leads to the merge requests of the project and to what is new in Tower', async () => {
    const { onMergeRequests, onUpdate } = show(NEWS);

    await fireEvent.click(screen.getByRole('button', { name: t('start_page.show') }));
    await fireEvent.click(screen.getByRole('button', { name: t('footer.update_news') }));

    expect(onMergeRequests).toHaveBeenCalledWith('/a');
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('lets Claude Code update itself, and offers to try again after a failure', async () => {
    const claude = (retry: boolean): StartNews => ({
      id: 'claude',
      tone: 'action',
      title: 'Claude Code',
      detail: 'alt',
      action: { kind: 'claudeUpdate', retry },
    });
    const { onClaudeUpdate, rerender } = show([claude(false)]);

    await fireEvent.click(screen.getByRole('button', { name: t('start_page.claude.update') }));
    await rerender({ news: [claude(true)] });
    await fireEvent.click(screen.getByRole('button', { name: t('start_page.claude.retry') }));

    expect(onClaudeUpdate).toHaveBeenCalledTimes(2);
  });

  it('holds the button and lets the lamp pulse while a row is busy', () => {
    const { container } = show([
      {
        id: 'claude',
        tone: 'info',
        title: 'Läuft',
        detail: '1 → 2',
        busy: true,
        action: { kind: 'claudeUpdate', retry: false },
      },
    ]);

    expect(screen.getByRole('button')).toHaveProperty('disabled', true);
    expect(screen.getByRole('listitem').getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('.lamp.busy')).toBeTruthy();
  });
});
