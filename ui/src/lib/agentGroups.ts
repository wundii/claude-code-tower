// Subagents Claude starts together, as one panel like a workflow (spec 0032, WG1 to WG5):
// calls of `Agent` or `Task` that follow each other in the conversation with nothing between
// them. A single one gets a panel of its own.

import type { Entry, Workflow, WorkflowAgent } from './bridge';

type ToolEntry = Extract<Entry, { kind: 'tool' }>;

/** The tools that start a subagent. */
const AGENT_TOOLS = new Set(['Agent', 'Task']);

/** Agents that started together, under the id of the first. */
export interface AgentGroup {
  /** The ids of the calls, in their order. */
  ids: string[];
  /** The agents in the shape of a workflow without phases, for the panel. */
  workflow: Workflow;
}

export interface AgentGroups {
  /** The groups by the id of their first call: the panel stands in its place. */
  byFirst: Map<string, AgentGroup>;
  /** The calls after the first of a group: they stand in the panel, not on their own. */
  inside: Set<string>;
}

function isAgent(entry: Entry): entry is ToolEntry {
  return entry.kind === 'tool' && AGENT_TOOLS.has(entry.name) && entry.workflow == null;
}

/** What one call says about its subagent. One in the background works while its task runs. */
function agentOf(entry: ToolEntry, index: number): WorkflowAgent {
  const state =
    entry.task != null || entry.outcome === 'running'
      ? 'running'
      : entry.outcome === 'failed'
        ? 'failed'
        : 'done';
  const last = entry.steps.at(-1);

  return {
    index,
    label: entry.summary,
    phase: null,
    agentId: entry.id,
    state,
    toolCalls: entry.steps.filter((step) => step.name != null).length,
    tokens: entry.tokens ?? 0,
    durationMs: 0,
    lastTool: last?.name ?? null,
    lastSummary: last?.summary ?? null,
  };
}

function groupOf(entries: ToolEntry[]): AgentGroup {
  const agents = entries.map((entry, position) => agentOf(entry, position + 1));
  const finished = agents.filter((agent) => agent.state !== 'running').length;
  const status =
    finished < agents.length
      ? 'running'
      : agents.some((agent) => agent.state === 'failed')
        ? 'failed'
        : 'completed';

  return {
    ids: entries.map((entry) => entry.id),
    workflow: {
      taskId: null,
      name: '',
      description: '',
      status,
      phases: [],
      agents,
      finished,
      phase: null,
      toolCalls: agents.reduce((sum, agent) => sum + agent.toolCalls, 0),
      tokens: agents.reduce((sum, agent) => sum + agent.tokens, 0),
      durationMs: 0,
    },
  };
}

/** The groups of agents in a conversation. */
export function agentGroups(conversation: Entry[]): AgentGroups {
  const byFirst = new Map<string, AgentGroup>();
  const inside = new Set<string>();
  let run: ToolEntry[] = [];

  const close = () => {
    if (run.length > 0) {
      const group = groupOf(run);
      byFirst.set(group.ids[0]!, group);
      for (const id of group.ids.slice(1)) inside.add(id);
    }
    run = [];
  };

  for (const entry of conversation) {
    if (isAgent(entry)) run.push(entry);
    else close();
  }
  close();

  return { byFirst, inside };
}
