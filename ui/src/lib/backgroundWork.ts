// The work beside the turn of a session, as the button over the field to write in counts it
// and its list shows it (spec 0033): by kind, each with what the conversation knows of it.

import type { BackgroundTask, Entry, TextKey, Workflow } from './bridge';

type ToolEntry = Extract<Entry, { kind: 'tool' }>;

/** The kinds of work Tower tells apart. Everything Claude Code names otherwise is `other`. */
export type WorkKind = 'shell' | 'agent' | 'workflow' | 'other';

/** The order of the counts on the button (HZ2). */
export const COUNT_ORDER: WorkKind[] = ['shell', 'agent', 'workflow', 'other'];

/** The order of the groups in the list (HL2). */
export const LIST_ORDER: WorkKind[] = ['workflow', 'agent', 'shell', 'other'];

/** The count of a kind, for one piece of work and for more. */
export const COUNT_TEXT: Record<WorkKind, { one: TextKey; many: TextKey }> = {
  shell: { one: 'background.shells.one', many: 'background.shells.many' },
  agent: { one: 'background.agents.one', many: 'background.agents.many' },
  workflow: { one: 'background.workflows.one', many: 'background.workflows.many' },
  other: { one: 'background.others.one', many: 'background.others.many' },
};

/** The heading of a kind in the list. */
export const GROUP_TEXT: Record<WorkKind, TextKey> = {
  shell: 'background.group.shells',
  agent: 'background.group.agents',
  workflow: 'background.group.workflows',
  other: 'background.group.others',
};

/** The kind of a piece of work, from the name Claude Code gives it. */
export function kindOf(task: BackgroundTask): WorkKind {
  switch (task.kind) {
    case 'local_bash':
      return 'shell';
    case 'local_agent':
      return 'agent';
    case 'local_workflow':
      return 'workflow';
    default:
      return 'other';
  }
}

/** The work of each kind that has any, in the given order. */
export function byKind(
  tasks: BackgroundTask[],
  order: WorkKind[],
): { kind: WorkKind; tasks: BackgroundTask[] }[] {
  return order
    .map((kind) => ({ kind, tasks: tasks.filter((task) => kindOf(task) === kind) }))
    .filter((group) => group.tasks.length > 0);
}

/** The tool call that started a piece of work, if the conversation has it. */
export function callOf(conversation: Entry[], task: BackgroundTask): ToolEntry | null {
  const id = task.toolUseId ?? null;
  if (id === null) return null;

  return (
    conversation.find((entry): entry is ToolEntry => entry.kind === 'tool' && entry.id === id) ??
    null
  );
}

/** How far a workflow is, as `3/7`; nothing before its first agent is known (HZ3). */
export function workflowShare(workflow: Workflow | null | undefined): string | null {
  if (!workflow || workflow.agents.length === 0) return null;

  return `${workflow.finished}/${workflow.agents.length}`;
}
