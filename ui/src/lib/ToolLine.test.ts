import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ToolLine from './ToolLine.svelte';
import { createExampleBridge } from './bridge';
import { createTranslate } from './i18n';

async function show(outcome: 'running' | 'succeeded' | 'failed') {
  const shell = await createExampleBridge().loadAppShell();
  const t = createTranslate(shell.texts);
  const onOpen = vi.fn();
  const view = render(ToolLine, {
    props: { name: 'Bash', summary: 'make help', outcome, t, onOpen },
  });

  return { t, view, onOpen, line: () => document.querySelector('.tool')! };
}

describe('ToolLine', () => {
  it('says that a tool runs', async () => {
    const { t } = await show('running');

    expect(screen.getByText('Bash')).toBeTruthy();
    expect(screen.getByText('make help')).toBeTruthy();
    expect(screen.getByText(t('console.tool.running'))).toBeTruthy();
  });

  it('says that a tool failed', async () => {
    const { t } = await show('failed');

    expect(screen.getByText(t('console.tool.failed'))).toBeTruthy();
  });

  it('lights up when the tool ends while it is shown', async () => {
    const { view, line } = await show('running');
    expect(line().classList.contains('just-ended')).toBe(false);

    await view.rerender({ outcome: 'succeeded' });

    expect(line().classList.contains('just-ended')).toBe(true);
  });

  it('does not light up for a tool that was over before it was shown', async () => {
    const { line } = await show('succeeded');

    expect(line().classList.contains('just-ended')).toBe(false);
  });

  it('asks to show the call in full when it is clicked', async () => {
    const { t, onOpen } = await show('succeeded');

    await fireEvent.click(screen.getByTitle(t('console.tool.open', { name: 'Bash' })));

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('shows how much a subagent has done and what it is at', async () => {
    const shell = await createExampleBridge().loadAppShell();
    const t = createTranslate(shell.texts);
    render(ToolLine, {
      props: {
        name: 'Agent',
        summary: 'Tests sichten',
        outcome: 'running',
        steps: [
          { id: 's1', name: 'Glob', summary: '*.test.ts', outcome: 'succeeded' },
          { id: 's2', name: 'Read', summary: 'ProjectList.test.ts', outcome: 'running' },
        ],
        t,
        onOpen: () => {},
      },
    });

    expect(screen.getByText(t('console.tool.step_count', { count: '2' }))).toBeTruthy();
    expect(screen.getByText('Read')).toBeTruthy();
    expect(screen.queryByText('Glob')).toBeNull();
  });
});
