import { describe, expect, it } from 'vitest';
import type { Workflow, WorkflowAgent } from './bridge';
import { agentsInSight, byPhase, tokenText } from './workflowView';

function agent(index: number, state: WorkflowAgent['state'], phase: number | null = 1) {
  return {
    index,
    label: `agent-${index}`,
    phase,
    agentId: `a${index}`,
    state,
    toolCalls: 0,
    tokens: 0,
    durationMs: 0,
    lastTool: null,
    lastSummary: null,
  } satisfies WorkflowAgent;
}

function workflow(agents: WorkflowAgent[]): Workflow {
  return {
    taskId: 'w1',
    name: 'probe',
    description: '',
    status: 'running',
    phases: [
      { index: 1, title: 'Eins' },
      { index: 2, title: 'Zwei' },
    ],
    agents,
    finished: 0,
    phase: 1,
    toolCalls: 0,
    tokens: 0,
    durationMs: 0,
  };
}

describe('workflowView', () => {
  it('shows every agent while there are not too many', () => {
    const agents = [agent(1, 'done'), agent(2, 'running')];

    expect(agentsInSight(agents, 12)).toEqual(agents);
  });

  it('shows those at work and those that ended last, in the order they started', () => {
    const agents = [
      agent(1, 'done'),
      agent(2, 'running'),
      agent(3, 'done'),
      agent(4, 'failed'),
      agent(5, 'running'),
    ];

    const shown = agentsInSight(agents, 3).map((shown) => shown.index);

    expect(shown).toEqual([2, 4, 5]);
  });

  it('puts the agents under their phase and those without one first', () => {
    const groups = byPhase(workflow([]), [agent(1, 'done', 2), agent(2, 'running', null)]);

    expect(groups.map((group) => group.title)).toEqual([null, 'Eins', 'Zwei']);
    expect(groups.map((group) => group.agents.length)).toEqual([1, 0, 1]);
  });

  it('writes tokens short, and nothing for none', () => {
    expect(tokenText(830, 'de')).toBe('830');
    expect(tokenText(12_430, 'de')).toBe('12,4k');
    expect(tokenText(12_430, 'en')).toBe('12.4k');
    expect(tokenText(1_234_000, 'de')).toBe('1,2M');
    expect(tokenText(0, 'de')).toBe('');
  });
});
