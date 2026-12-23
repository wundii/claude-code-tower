import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type Entry, type ToolOutcome } from './bridge';
import { EXAMPLE_WORKFLOW_REQUEST } from './bridge/example';
import CommandsView from './CommandsView.svelte';
import { createTranslate } from './i18n';
import { SessionsState } from './sessions.svelte';

async function show(sessionId = 'beispiel-1') {
  const bridge = createExampleBridge();
  const t = createTranslate((await bridge.loadAppShell()).texts);
  const sessions = new SessionsState(bridge);
  await sessions.load();
  await sessions.select(sessionId);
  render(CommandsView, { props: { sessions, t } });

  return { sessions, t };
}

describe('CommandsView', () => {
  it('lists the tool calls of the session in their order', async () => {
    const { sessions } = await show();

    const rows = within(screen.getByRole('list')).getAllByRole('button');

    expect(rows).toHaveLength(sessions.toolCallIds.length);
    expect(rows[0]?.textContent).toContain('1');
    expect(rows[1]?.textContent).toContain('Bash');
  });

  it('says how long a call runs by now and how long one took, unless it was over at once', async () => {
    const bridge = createExampleBridge();
    const t = createTranslate((await bridge.loadAppShell()).texts);
    const sessions = new SessionsState(bridge);
    await sessions.load();
    await sessions.select('beispiel-1');
    const tool = (
      id: string,
      more: { outcome: ToolOutcome; startedSeconds?: number; seconds?: number },
    ): Entry => ({ kind: 'tool', id, name: 'Bash', summary: id, steps: [], ...more });
    sessions.conversation = [
      tool('quick', { outcome: 'succeeded', startedSeconds: 1000, seconds: 0 }),
      tool('slow', { outcome: 'failed', startedSeconds: 1000, seconds: 75 }),
      tool('still', { outcome: 'running', startedSeconds: 1000 }),
      tool('unknown', { outcome: 'running' }),
    ];
    render(CommandsView, { props: { sessions, t, now: () => 1042 } });

    const rows = within(screen.getByRole('list')).getAllByRole('button');
    const time = (row: HTMLElement | undefined) => row?.querySelector('.took')?.textContent;

    expect(time(rows[0])).toBeUndefined();
    expect(time(rows[1])).toBe('1:15');
    expect(time(rows[2])).toBe('0:42');
    expect(rows[2]?.textContent).toContain(t('console.tool.running'));
    expect(time(rows[3])).toBeUndefined();
  });

  it('marks a call that failed', async () => {
    const { t } = await show();

    const failed = within(screen.getByRole('list'))
      .getAllByRole('button')
      .filter((row) => row.textContent?.includes(t('console.tool.failed')));

    expect(failed.length).toBeGreaterThan(0);
  });

  it('shows the picked call in full and marks its row', async () => {
    const { sessions } = await show();
    const rows = within(screen.getByRole('list')).getAllByRole('button');

    await fireEvent.click(rows[1]!);

    expect(sessions.toolCallId).toBe(sessions.toolCallIds[1]);
    expect(rows[1]?.getAttribute('aria-current')).toBe('true');
    expect(await screen.findByText('Listet die Befehle des Makefiles auf')).toBeTruthy();
  });

  it('shows a workflow with its agents, and the steps of the one that is unfolded', async () => {
    const { sessions, t } = await show();
    await sessions.send(EXAMPLE_WORKFLOW_REQUEST);
    const row = within(screen.getByRole('list'))
      .getAllByRole('button')
      .find((candidate) => candidate.textContent?.includes('spec-umsetzung-nachtragen'));
    expect(row?.textContent).toContain(t('workflow.status.running'));

    sessions.showToolCall('workflow-laeuft', 'a31');

    expect(await screen.findByRole('button', { name: t('workflow.stop') })).toBeTruthy();
    expect(
      await screen.findByText('Drei Anforderungen sind umgesetzt, eine fehlt noch.'),
    ).toBeTruthy();

    await fireEvent.click(
      screen.getByTitle(t('workflow.agent.close', { label: 'Berichte abgleichen' })),
    );
    expect(sessions.workflowAgent).toBeNull();
  });

  it('says that a session has run no command yet', async () => {
    const { sessions, t } = await show();
    sessions.conversation = [];

    expect(await screen.findByText(t('views.commands_empty'))).toBeTruthy();
  });

  it('stands in for the list while the conversation is on its way, instead of saying it is empty', async () => {
    const { sessions, t } = await show();
    sessions.conversation = [];
    sessions.loadingConversation = true;

    const waiting = await screen.findByRole('status', { name: t('views.commands_loading') });
    expect(waiting.querySelectorAll('.row').length).toBeGreaterThan(0);
    expect(screen.queryByText(t('views.commands_empty'))).toBeNull();
  });
});
