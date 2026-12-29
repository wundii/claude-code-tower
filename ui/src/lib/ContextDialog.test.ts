import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ContextError, ContextUsage } from './bridge';
import { createExampleBridge } from './bridge';
import ContextDialog from './ContextDialog.svelte';
import { ContextKept } from './contextKept.svelte';
import { createTranslate } from './i18n';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

const USAGE: ContextUsage = {
  model: 'claude-opus-5-5',
  tokens: 78_300,
  limit: 400_000,
  categories: [
    { name: 'Messages', tokens: 49_400, permille: 124 },
    { name: 'Free space', tokens: 288_700, permille: 722 },
  ],
  tools: ['Bash', 'Read', 'mcp__atlassian__search'],
  sections: [
    {
      title: 'Memory Files',
      columns: ['Type', 'Path', 'Tokens'],
      rows: [['User', '/home/me/.claude/CLAUDE.md', '1200']],
    },
  ],
};

function show(load: () => Promise<ContextUsage>) {
  render(ContextDialog, { props: { load, locale: 'de', t, onClose: vi.fn() } });
}

describe('ContextDialog', () => {
  it('shows the tokens, the categories in German and the sections', async () => {
    show(async () => USAGE);

    expect(
      await screen.findByText(t('context.tokens', { used: '78,3k', limit: '400k', percent: '20' })),
    ).toBeTruthy();
    expect(screen.getByText(t('context.category.messages'))).toBeTruthy();
    expect(screen.getByText(t('context.category.free_space'))).toBeTruthy();
    expect(screen.getByText('12,4 %')).toBeTruthy();
    expect(screen.getByText(t('context.category.memory_files'))).toBeTruthy();
    expect(screen.getByText('1,2k')).toBeTruthy();
  });

  it('takes the other parts of the bar back while the pointer is on a category', async () => {
    show(async () => USAGE);
    const row = (await screen.findByText(t('context.category.messages'))).closest('li')!;
    const muted = () =>
      [...document.querySelectorAll('.bar i')].map((part) => part.classList.contains('muted'));

    await fireEvent.pointerEnter(row);
    expect(muted()).toEqual([false, true]);

    await fireEvent.pointerLeave(row.parentElement!);
    expect(muted()).toEqual([false, false]);
  });

  it('opens a section from its category and a memory file from its row', async () => {
    const onOpenFile = vi.fn();
    render(ContextDialog, {
      props: {
        load: async () => ({
          ...USAGE,
          categories: [{ name: 'Memory files', tokens: 1200, permille: 3 }],
        }),
        locale: 'de',
        t,
        onClose: vi.fn(),
        onOpenFile,
      },
    });

    const category = await screen.findByRole('button', {
      name: t('context.category.memory_files'),
    });
    await fireEvent.click(category);
    expect(document.querySelector('details')?.open).toBe(true);

    await fireEvent.click(screen.getByRole('button', { name: '/home/me/.claude/CLAUDE.md' }));
    expect(onOpenFile).toHaveBeenCalledWith('/home/me/.claude/CLAUDE.md');
  });

  it('comes again as it was left, without asking anew (KF3)', async () => {
    const kept = new ContextKept();
    const load = vi.fn(async () => ({
      ...USAGE,
      categories: [{ name: 'Memory files', tokens: 1200, permille: 3 }],
    }));
    const props = { load, locale: 'de' as const, t, onClose: vi.fn(), kept };
    const first = render(ContextDialog, { props });
    await fireEvent.click(
      await screen.findByRole('button', { name: t('context.category.memory_files') }),
    );
    first.unmount();

    render(ContextDialog, { props });

    expect(screen.getByText('/home/me/.claude/CLAUDE.md')).toBeTruthy();
    expect(kept.opened.has('Memory Files')).toBe(true);
    expect(load).toHaveBeenCalledOnce();
  });

  it('says that a session without a message has no context yet', async () => {
    const none: ContextError = { kind: 'noConversation' };
    show(async () => {
      throw none;
    });

    expect(await screen.findByText(t('context.no_conversation'))).toBeTruthy();
  });

  it('lists the tools by name and says what the system prompt holds (KI12, KI13)', async () => {
    show(async () => ({
      ...USAGE,
      categories: [
        { name: 'System prompt', tokens: 2700, permille: 7 },
        { name: 'System tools (deferred)', tokens: 13_800, permille: 34 },
      ],
    }));

    await fireEvent.click(
      await screen.findByRole('button', { name: t('context.category.system_prompt') }),
    );
    expect(screen.getByText(t('context.system_prompt'))).toBeTruthy();

    await fireEvent.click(
      screen.getByRole('button', { name: t('context.category.system_tools_deferred') }),
    );
    expect(screen.getByText('Bash')).toBeTruthy();
    expect(screen.queryByText('mcp__atlassian__search')).toBeNull();
    expect(screen.getByText(t('context.tools_deferred', { tokens: '13,8k' }))).toBeTruthy();
  });

  it('names why Claude Code could not be asked, and asks again on request', async () => {
    const failed: ContextError = { kind: 'notAsked', reason: 'claude not found' };
    const load = vi.fn(async (): Promise<ContextUsage> => {
      throw failed;
    });
    show(load);

    expect(await screen.findByText('claude not found')).toBeTruthy();
    load.mockResolvedValueOnce(USAGE);
    await fireEvent.click(screen.getByRole('button', { name: t('context.reload') }));

    expect(await screen.findByText(t('context.category.messages'))).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('names what Claude Code said when its answer cannot be read', async () => {
    const failed: ContextError = { kind: 'notUnderstood', reason: 'Session is busy' };
    show(
      vi.fn(async (): Promise<ContextUsage> => {
        throw failed;
      }),
    );

    expect(await screen.findByText(t('context.failed'))).toBeTruthy();
    expect(screen.getByText('Session is busy')).toBeTruthy();
  });

  it('names a session Tower does not know', async () => {
    const unknown: ContextError = { kind: 'unknownSession' };
    show(
      vi.fn(async (): Promise<ContextUsage> => {
        throw unknown;
      }),
    );
    expect(await screen.findByText(t('context.unknown_session'))).toBeTruthy();
  });
});
