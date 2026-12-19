import { describe, expect, it } from 'vitest';
import { agentGroups } from './agentGroups';
import type { Entry } from './bridge';

function tool(
  id: string,
  name = 'Agent',
  outcome: 'running' | 'succeeded' | 'failed' = 'succeeded',
  task: string | null = null,
): Entry {
  return {
    kind: 'tool',
    id,
    name,
    summary: `Aufgabe ${id}`,
    outcome,
    steps: [{ id: `${id}-1`, name: 'Read', summary: 'a.txt', outcome: 'succeeded' }],
    task,
  };
}
const text: Entry = { kind: 'assistant', text: 'Weiter.', streaming: false };

describe('agentGroups', () => {
  it('puts agents that follow each other into one group, under the first', () => {
    const { byFirst, inside } = agentGroups([tool('a'), tool('b', 'Task'), tool('c'), text]);

    expect([...byFirst.keys()]).toEqual(['a']);
    expect([...inside]).toEqual(['b', 'c']);
    const { workflow } = byFirst.get('a')!;
    expect(workflow.agents.map((agent) => agent.label)).toEqual([
      'Aufgabe a',
      'Aufgabe b',
      'Aufgabe c',
    ]);
    expect(workflow.agents[0]).toMatchObject({ agentId: 'a', toolCalls: 1, lastTool: 'Read' });
    expect(workflow.status).toBe('completed');
  });

  it('gives a single agent and agents with something between them a panel each', () => {
    const { byFirst, inside } = agentGroups([
      tool('a'),
      text,
      tool('b'),
      tool('r', 'Read'),
      tool('c'),
    ]);

    expect([...byFirst.keys()]).toEqual(['a', 'b', 'c']);
    expect(byFirst.get('a')!.workflow.agents).toHaveLength(1);
    expect(inside.size).toBe(0);
  });

  it('counts an agent in the background as at work while its task runs', () => {
    const { workflow } = agentGroups([
      tool('a', 'Agent', 'succeeded', 'task-1'),
      tool('b', 'Agent', 'failed'),
    ]).byFirst.get('a')!;

    expect(workflow.agents.map((agent) => agent.state)).toEqual(['running', 'failed']);
    expect(workflow.finished).toBe(1);
    expect(workflow.status).toBe('running');
  });

  it('gives each agent the tokens its call used, and the group their sum', () => {
    const used = (entry: Entry, tokens: number): Entry => ({ ...entry, tokens }) as Entry;
    const { workflow } = agentGroups([used(tool('a'), 1200), tool('b')]).byFirst.get('a')!;

    expect(workflow.agents.map((agent) => agent.tokens)).toEqual([1200, 0]);
    expect(workflow.tokens).toBe(1200);
  });

  it('says a group failed once all are over and one failed', () => {
    const { workflow } = agentGroups([tool('a'), tool('b', 'Agent', 'failed')]).byFirst.get('a')!;

    expect(workflow.status).toBe('failed');
  });
});
