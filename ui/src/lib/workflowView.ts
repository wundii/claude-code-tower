// How the panel of a workflow lays out what the core says about it (spec 0032): which agents
// stand under which phase, which are in sight, and how a duration reads.

import type { Locale, TextKey, Workflow, WorkflowAgent, WorkflowStatus } from './bridge';

/** How many agents the panel in the conversation shows at most (WT6). */
export const MOST_AGENTS_SHOWN = 12;

/** The word for the state of a workflow. */
export const STATUS_TEXT: Record<WorkflowStatus, TextKey> = {
  running: 'workflow.status.running',
  completed: 'workflow.status.completed',
  failed: 'workflow.status.failed',
  stopped: 'workflow.status.stopped',
};

/** The agents under one heading. `title` is `null` for agents without a phase. */
export interface PhaseGroup {
  index: number | null;
  title: string | null;
  agents: WorkflowAgent[];
}

/** Whether an agent is over, well or not. */
export function isOver(agent: WorkflowAgent): boolean {
  return agent.state !== 'running' && agent.state !== 'waiting';
}

/**
 * The agents in sight when not all of them may be: those at work, and the rest filled up with
 * those that ended last. They keep the order they started in.
 */
export function agentsInSight(agents: WorkflowAgent[], most: number): WorkflowAgent[] {
  if (agents.length <= most) return agents;

  const atWork = agents.filter((agent) => !isOver(agent)).slice(0, most);
  const room = most - atWork.length;
  const lastOver = room > 0 ? agents.filter(isOver).slice(-room) : [];
  const shown = new Set([...atWork, ...lastOver]);

  return agents.filter((agent) => shown.has(agent));
}

/**
 * The agents by phase, in the order of the phases. Every phase of the workflow has its
 * heading, also one no agent has started in yet; agents without a known phase come first.
 */
export function byPhase(workflow: Workflow, agents: WorkflowAgent[]): PhaseGroup[] {
  const known = new Set(workflow.phases.map((phase) => phase.index));
  const loose = agents.filter((agent) => agent.phase == null || !known.has(agent.phase));
  const groups: PhaseGroup[] = workflow.phases.map((phase) => ({
    index: phase.index,
    title: phase.title,
    agents: agents.filter((agent) => agent.phase === phase.index),
  }));

  return loose.length > 0 ? [{ index: null, title: null, agents: loose }, ...groups] : groups;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * How long something took, in seconds or, from a minute on, in minutes. The units are the SI
 * ones, which read the same in every language Tower speaks. Nothing for no time at all.
 */
export function durationText(millis: number, locale: Locale): string {
  if (millis <= 0) return '';

  const [unit, amount] = millis >= MINUTE ? ['min', millis / MINUTE] : ['s', millis / SECOND];
  const digits = unit === 's' ? 0 : 1;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(amount);

  return `${number} ${unit}`;
}
