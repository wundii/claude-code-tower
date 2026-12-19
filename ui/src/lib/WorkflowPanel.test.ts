import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Workflow } from './bridge';
import { createExampleBridge } from './bridge';
import { exampleWorkflowEntries } from './bridge/example';
import { createTranslate } from './i18n';
import WorkflowPanel from './WorkflowPanel.svelte';
import { tokenText } from './workflowView';

/** The workflow of the example, while it runs or once it is over. */
function workflowOf(over: boolean): Workflow {
  const call = exampleWorkflowEntries(over).find((entry) => entry.kind === 'tool');
  if (call?.kind !== 'tool' || !call.workflow) throw new Error('the example has a workflow');

  return call.workflow;
}

async function show(workflow: Workflow, mode: 'conversation' | 'commands' = 'conversation') {
  const t = createTranslate((await createExampleBridge().loadAppShell()).texts);
  const onOpen = vi.fn();
  const onAgent = vi.fn();
  const view = render(WorkflowPanel, {
    props: { name: 'Workflow', workflow, mode, t, onOpen, onAgent },
  });

  return { t, view, onOpen, onAgent };
}

describe('WorkflowPanel', () => {
  it('shows a dash per agent, how many are done and the agents by phase', async () => {
    const { t } = await show(workflowOf(false));

    expect(document.querySelectorAll('.dashes i')).toHaveLength(7);
    expect(screen.getByText(t('workflow.finished', { done: '5', count: '7' }))).toBeTruthy();
    expect(screen.getByText(t('workflow.status.running'))).toBeTruthy();
    expect(
      screen.getByText(t('workflow.phase', { number: '2', title: 'Abgleichen' })),
    ).toBeTruthy();
    expect(screen.getByText('Grep')).toBeTruthy();
  });

  it('shows the tokens of each agent and their sum instead of the time', async () => {
    const workflow = workflowOf(false);
    const { t } = await show(workflow);

    const first = workflow.agents[0]!;
    expect(
      screen.getAllByText(t('workflow.tokens', { count: tokenText(first.tokens, 'de') })).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(t('workflow.tokens', { count: tokenText(workflow.tokens, 'de') })),
    ).toBeTruthy();
    expect(screen.queryByText('48 s')).toBeNull();
  });

  it('says that the workflow starts while no agent is known', async () => {
    const { t } = await show({ ...workflowOf(false), agents: [], finished: 0 });

    expect(screen.getByText(t('workflow.starting'))).toBeTruthy();
    expect(document.querySelector('.dashes')).toBeNull();
  });

  it('folds the agents away at the end, and the arrow unfolds them again', async () => {
    const { t } = await show(workflowOf(true));
    expect(screen.queryByText(t('workflow.phase', { number: '1', title: 'Prüfen' }))).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: t('workflow.expand') }));
    expect(screen.getByText(t('workflow.phase', { number: '1', title: 'Prüfen' }))).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: t('workflow.collapse') }));
    expect(screen.queryByText(t('workflow.phase', { number: '1', title: 'Prüfen' }))).toBeNull();
  });

  it('opens the call from its line and names the agent that was clicked', async () => {
    const { onOpen, onAgent } = await show(workflowOf(false));

    await fireEvent.click(screen.getByText('Workflow'));
    await fireEvent.click(screen.getByText('Berichte abgleichen'));

    expect(onOpen).toHaveBeenCalled();
    expect(onAgent).toHaveBeenCalledWith('a31');
  });

  it('shows at most twelve agents in the conversation, and all on request', async () => {
    const many = workflowOf(false);
    const agents = Array.from({ length: 15 }, (_, index) => ({
      ...many.agents[0]!,
      index: index + 1,
      label: `agent-${index + 1}`,
      agentId: `a${index + 1}`,
    }));
    const { t } = await show({ ...many, agents });
    expect(document.querySelectorAll('.agent')).toHaveLength(12);

    await fireEvent.click(screen.getByText(t('workflow.more', { count: '3' })));

    expect(document.querySelectorAll('.agent')).toHaveLength(15);
  });

  it('keeps every agent in sight in the commands, and has no arrow to fold them', async () => {
    const { t } = await show({ ...workflowOf(true) }, 'commands');

    expect(document.querySelectorAll('.agent')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: t('workflow.collapse') })).toBeNull();
  });
});
