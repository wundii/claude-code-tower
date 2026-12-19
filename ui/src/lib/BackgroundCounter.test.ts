import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import BackgroundCounter from './BackgroundCounter.svelte';
import type { BackgroundTask, Entry } from './bridge';
import { createExampleBridge } from './bridge';
import { exampleWorkflowEntries } from './bridge/example';
import { createTranslate } from './i18n';

const NOW = 1_800_000_000;

function task(id: string, kind: string, description: string, toolUseId?: string): BackgroundTask {
  return { id, kind, description, backgrounded: true, toolUseId: toolUseId ?? null };
}

const AGENT_CALL: Entry = {
  kind: 'tool',
  id: 'call-agent',
  name: 'Agent',
  summary: 'Texte suchen',
  outcome: 'running',
  steps: [
    { id: 's1', name: 'Read', summary: 'de.toml', outcome: 'succeeded' },
    { id: 's2', name: 'Grep', summary: 'TextKey:: crates', outcome: 'running' },
  ],
  task: 'a1',
};

const WORKFLOW_ENTRIES = exampleWorkflowEntries(false);
const WORKFLOW_CALL = WORKFLOW_ENTRIES.find((entry) => entry.kind === 'tool');
const WORKFLOW_ID = WORKFLOW_CALL?.kind === 'tool' ? WORKFLOW_CALL.id : '';

const MANY: BackgroundTask[] = [
  task('b1', 'local_bash', 'make test'),
  task('w1', 'local_workflow', 'Je Spec den Code prüfen', WORKFLOW_ID),
  task('a1', 'local_agent', 'Texte suchen', 'call-agent'),
  task('b2', 'local_bash', 'pnpm dev'),
  task('m1', 'remote_session', 'Etwas anderes'),
];

async function show(tasks: BackgroundTask[], conversation: Entry[] = []) {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onShow = vi.fn();
  const onStop = vi.fn();
  let now = NOW;
  const view = render(BackgroundCounter, {
    props: {
      tasks,
      conversation,
      t,
      since: (one: BackgroundTask) => (one.id === 'b1' ? NOW - 102 : NOW - 5),
      onShow,
      onStop,
      now: () => now,
    },
  });
  const button = screen.getByRole('button', { name: new RegExp(t('background.title')) });

  return { t, view, onShow, onStop, button, later: (seconds: number) => (now += seconds) };
}

describe('BackgroundCounter', () => {
  it('counts one shell in the singular', async () => {
    const { t, button } = await show([task('b1', 'local_bash', 'make test')]);

    expect(button.textContent).toContain(t('background.shells.one', { count: '1' }));
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('counts per kind in its order, with the state of the one workflow', async () => {
    const { t, button } = await show(MANY, [...WORKFLOW_ENTRIES, AGENT_CALL]);

    const counts = [...button.querySelectorAll('.count')].map((count) => count.textContent?.trim());
    expect(counts).toEqual([
      t('background.shells.many', { count: '2' }),
      t('background.agents.one', { count: '1' }),
      `${t('background.workflows.one', { count: '1' })} 5/7`,
      t('background.others.one', { count: '1' }),
    ]);
  });

  it('lists the work by kind, workflows first, with state and running time', async () => {
    const { t, button } = await show(MANY, [...WORKFLOW_ENTRIES, AGENT_CALL]);

    await fireEvent.click(button);

    const list = screen.getByRole('dialog', { name: t('background.title') });
    const headings = within(list)
      .getAllByRole('heading')
      .map((heading) => heading.textContent?.trim());
    expect(headings).toEqual([
      `${t('background.group.workflows')} · 1`,
      `${t('background.group.agents')} · 1`,
      `${t('background.group.shells')} · 2`,
      `${t('background.group.others')} · 1`,
    ]);
    expect(list.textContent).toContain(t('background.workflow_done', { done: '5', all: '7' }));
    expect(list.textContent).toContain(t('workflow.phase', { number: '2', title: 'Abgleichen' }));
    expect(list.querySelectorAll('.dashes i')).toHaveLength(7);
    expect(list.textContent).toContain('TextKey:: crates');
    expect(within(list).getByText('Grep').tagName).toBe('B');
    expect(within(list).getByText('1:42')).toBeTruthy();
  });

  it('shows the tokens of an agent and of a workflow instead of their running time', async () => {
    const agent: Entry = { ...AGENT_CALL, tokens: 24_600 } as Entry;
    const { t, button } = await show(MANY, [...WORKFLOW_ENTRIES, agent]);

    await fireEvent.click(button);

    const list = screen.getByRole('dialog', { name: t('background.title') });
    expect(list.textContent).toContain(t('workflow.tokens', { count: '24,6k' }));
    expect(list.textContent).toContain(t('workflow.tokens', { count: '286,4k' }));
    expect(within(list).getByText('1:42')).toBeTruthy();
  });

  it('counts the running time on while the list is open', async () => {
    vi.useFakeTimers();
    try {
      const { button, later } = await show([task('b1', 'local_bash', 'make test')]);
      await fireEvent.click(button);
      expect(screen.getByText('1:42')).toBeTruthy();

      later(3);
      await vi.advanceTimersByTimeAsync(1000);

      expect(screen.getByText('1:45')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes on a second click and on Escape', async () => {
    const { button } = await show(MANY);

    await fireEvent.click(button);
    expect(screen.getByRole('dialog')).toBeTruthy();
    await fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');

    await fireEvent.click(button);
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes once the last piece of work is over', async () => {
    const { button, view } = await show([task('b1', 'local_bash', 'make test')]);
    await fireEvent.click(button);

    await view.rerender({ tasks: [] });

    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('stops a piece of work', async () => {
    const { t, button, onStop } = await show(MANY);
    await fireEvent.click(button);

    await fireEvent.click(screen.getByLabelText(t('background.stop', { description: 'pnpm dev' })));

    expect(onStop).toHaveBeenCalledWith('b2');
  });

  it('shows the call that started a piece of work, and is only text without one', async () => {
    const { button, onShow } = await show(MANY, [...WORKFLOW_ENTRIES, AGENT_CALL]);
    await fireEvent.click(button);

    expect(screen.getByText('make test').tagName).toBe('SPAN');
    await fireEvent.click(screen.getByRole('button', { name: 'Texte suchen' }));

    expect(onShow).toHaveBeenCalledWith('call-agent');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});
