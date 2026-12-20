<script lang="ts">
  // A workflow as a panel (spec 0032): a line with a dash per agent and how many are done, a
  // thin line that fills with them, and the agents by phase with what each is at. In the
  // conversation the line opens the call, the arrow folds the agents away, and a workflow that
  // is over shows the line alone. In the commands of a session the agents stay in sight, all of
  // them, and a click on one unfolds its steps below it.
  import type { Snippet } from 'svelte';
  import type { AgentState, Locale, TextKey, Workflow, WorkflowAgent } from './bridge';
  import type { Translate } from './i18n';
  import {
    MOST_AGENTS_SHOWN,
    STATUS_TEXT,
    agentsInSight,
    byPhase,
    tokenText,
  } from './workflowView';

  let {
    name,
    workflow,
    mode,
    locale = 'de',
    t,
    onOpen,
    onAgent,
    openAgent = null,
    steps,
  }: {
    /** The name of the tool that started the workflow. */
    name: string;
    workflow: Workflow;
    /** In the conversation, or in the detail of the commands of a session. */
    mode: 'conversation' | 'commands';
    /** For numbers and durations. */
    locale?: Locale;
    t: Translate;
    /** Shows the call in full. Only in the conversation. */
    onOpen?: () => void;
    /** A click on an agent. */
    onAgent: (agentId: string) => void;
    /** The agent whose steps are unfolded. Only in the commands. */
    openAgent?: string | null;
    /** What stands below the unfolded agent: its steps. */
    steps?: Snippet<[WorkflowAgent]>;
  } = $props();

  const inConversation = $derived(mode === 'conversation');
  /** Name and description, as far as they are known. */
  const summary = $derived(
    [workflow.name, workflow.description].filter((part) => part !== '').join(' · '),
  );
  const running = $derived(workflow.status === 'running');

  /** What the user chose with the arrow, until the workflow changes its state. */
  let folded = $state<boolean | null>(null);
  $effect(() => {
    void workflow.status;
    folded = null;
  });
  const open = $derived(!inConversation || !(folded ?? !running));

  /** The user asked for every agent, beyond the limit of the conversation (WT6). */
  let everyAgent = $state(false);
  const shown = $derived(
    inConversation && !everyAgent
      ? agentsInSight(workflow.agents, MOST_AGENTS_SHOWN)
      : workflow.agents,
  );
  const hidden = $derived(workflow.agents.length - shown.length);
  const groups = $derived(byPhase(workflow, shown));

  const filled = $derived(
    workflow.agents.length === 0 ? 0 : workflow.finished / workflow.agents.length,
  );

  const STATE_TEXT: Record<Exclude<AgentState, 'running'>, TextKey> = {
    waiting: 'workflow.agent.waiting',
    done: 'workflow.agent.done',
    failed: 'workflow.agent.failed',
    stopped: 'workflow.agent.stopped',
  };
</script>

{#snippet dashes()}
  {#if workflow.agents.length === 0 && running}
    <span class="count">{t('workflow.starting')}</span>
  {:else}
    <span class="dashes" aria-hidden="true">
      {#each workflow.agents as agent (agent.index)}
        <i class={agent.state}></i>
      {/each}
    </span>
    <span class="count">
      {t('workflow.finished', {
        done: `${workflow.finished}`,
        count: `${workflow.agents.length}`,
      })}
    </span>
    <!-- In the commands the numbers above the panel say it already (WK4). -->
    {#if inConversation && workflow.tokens > 0}
      <span class="count sum">
        {t('workflow.tokens', { count: tokenText(workflow.tokens, locale) })}
      </span>
    {/if}
  {/if}
{/snippet}

<div class="workflow {mode}" class:running>
  <div class="head">
    {#if inConversation}
      <button
        class="open"
        type="button"
        title={t('console.tool.open', { name })}
        onclick={() => onOpen?.()}
      >
        <span class="name">{name}</span>
        <span class="summary">{summary}</span>
        {@render dashes()}
        <span class="status {workflow.status}">{t(STATUS_TEXT[workflow.status])}</span>
      </button>
      <button
        class="fold"
        class:folded={!open}
        type="button"
        aria-expanded={open}
        aria-label={open ? t('workflow.collapse') : t('workflow.expand')}
        title={open ? t('workflow.collapse') : t('workflow.expand')}
        onclick={() => (folded = open)}
      >
        <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
          <path d="M1 1l5 5-5 5" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    {:else}
      <span class="name">{t('workflow.agents')}</span>
      <span class="summary"></span>
      {@render dashes()}
    {/if}
  </div>
  <div class="runway" aria-hidden="true">
    <i style:clip-path="inset(0 {(1 - filled) * 100}% 0 0)"></i>
  </div>

  {#if open && workflow.agents.length > 0}
    <div class="agents">
      {#each groups as group (group.index)}
        {#if group.title !== null}
          <div class="phase">
            {t('workflow.phase', { number: `${group.index}`, title: group.title })}
          </div>
        {/if}
        {#each group.agents as agent (agent.index)}
          {@const unfolded = !inConversation && !!agent.agentId && agent.agentId === openAgent}
          <button
            class="agent"
            class:unfolded
            type="button"
            disabled={!agent.agentId}
            aria-expanded={inConversation ? undefined : unfolded}
            title={unfolded
              ? t('workflow.agent.close', { label: agent.label })
              : t('workflow.agent.open', { label: agent.label })}
            onclick={() => {
              if (agent.agentId) onAgent(agent.agentId);
            }}
          >
            <span class="dot {agent.state}" aria-hidden="true"></span>
            <span class="label">{agent.label}</span>
            <span class="step">
              {#if agent.state === 'running'}
                {#if agent.lastTool}<b>{agent.lastTool}</b>{/if}
                {agent.lastSummary ?? ''}
              {:else}
                {t(STATE_TEXT[agent.state])}
              {/if}
            </span>
            <span class="number calls">
              {agent.toolCalls > 0 ? t('workflow.calls', { count: `${agent.toolCalls}` }) : ''}
            </span>
            <span class="number tokens">
              {agent.tokens > 0
                ? t('workflow.tokens', { count: tokenText(agent.tokens, locale) })
                : ''}
            </span>
            {#if !inConversation}
              <svg class="chevron" aria-hidden="true" width="7" height="12" viewBox="0 0 7 12">
                <path d="M1 1l5 5-5 5" stroke="currentColor" stroke-width="1.6" fill="none" />
              </svg>
            {/if}
          </button>
          {#if unfolded && steps}
            <div class="steps">{@render steps(agent)}</div>
          {/if}
        {/each}
      {/each}
      {#if hidden > 0}
        <button class="more" type="button" onclick={() => (everyAgent = true)}>
          {t('workflow.more', { count: `${hidden}` })}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .workflow {
    width: 100%;
    max-width: var(--conversation-width);
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .workflow.commands {
    flex: none;
    max-width: 960px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--space-10);
    min-height: 36px;
    padding: 0 var(--space-12);
    white-space: nowrap;
  }

  .conversation .head {
    gap: 0;
    padding: 0;
  }

  button {
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .open {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-10);
    min-width: 0;
    min-height: 36px;
    padding: 0 var(--space-6) 0 var(--space-12);
  }

  .open:hover .name,
  .open:hover .summary {
    color: var(--color-text-strong);
  }

  .fold {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 36px;
    color: var(--color-text-faint);
  }

  .fold:hover {
    color: var(--color-text-strong);
  }

  .fold svg {
    transform: rotate(90deg);
    transition: transform var(--motion-fast) var(--ease);
  }

  .fold.folded svg {
    transform: none;
  }

  .name {
    flex: none;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .summary {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
  }

  .dashes {
    display: flex;
    flex: none;
    gap: var(--space-4);
  }

  .dashes i {
    width: 16px;
    height: 5px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-sm);
  }

  .count {
    flex: none;
    color: var(--color-text-muted);
  }

  .status {
    flex: none;
    color: var(--color-signal-done);
  }

  .status.running {
    color: var(--color-signal-working);
    text-shadow: var(--glow-sm) var(--color-signal-working);
  }

  .status.failed {
    color: var(--color-feedback-error);
  }

  .status.stopped {
    color: var(--color-signal-ended);
  }

  .runway {
    height: 2px;
    background: var(--color-surface-line);
  }

  .runway i {
    display: block;
    height: 100%;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end),
      var(--color-signal-working)
    );
    /* The gradient spans the whole runway; only the finished part shows of it. */
    transition: clip-path var(--motion-medium) var(--ease);
  }

  .agents {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-8) var(--space-8) var(--space-10);
  }

  .phase {
    margin: var(--space-8) var(--space-6) var(--space-2);
    font-family: var(--font-text, inherit);
    font-size: var(--font-size-sm);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-faint);
  }

  .phase:first-child {
    margin-top: var(--space-2);
  }

  .agent {
    display: grid;
    grid-template-columns: 10px minmax(0, 230px) minmax(0, 1fr) 88px 96px;
    align-items: center;
    gap: var(--space-12);
    min-height: 26px;
    padding: 0 var(--space-6);
    border-radius: var(--radius-md);
  }

  /* In "Befehle" the detail is narrow: the name gets the whole line, the step one below it. */
  .commands .agent {
    grid-template-areas:
      'dot label calls tokens chevron'
      '. step step step .';
    grid-template-columns: 10px minmax(0, 1fr) auto 96px 8px;
    gap: 0 var(--space-10);
    padding: var(--space-4) var(--space-6);
  }

  .commands .agent > .dot {
    grid-area: dot;
  }

  .commands .agent > .label {
    grid-area: label;
  }

  .commands .agent > .step {
    grid-area: step;
    font-size: 0.92em;
  }

  .commands .agent > .calls {
    grid-area: calls;
  }

  .commands .agent > .tokens {
    grid-area: tokens;
  }

  .commands .agent > .chevron {
    grid-area: chevron;
  }

  .agent:hover:not(:disabled),
  .agent.unfolded {
    background: var(--color-surface-hover);
  }

  .agent:disabled {
    cursor: default;
  }

  .label {
    overflow: hidden;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .step {
    overflow: hidden;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .step b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-normal);
  }

  .number {
    color: var(--color-text-faint);
    text-align: right;
    white-space: nowrap;
  }

  .chevron {
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  .unfolded .chevron {
    color: var(--color-text-strong);
    transform: rotate(90deg);
  }

  .dot {
    width: 9px;
    height: 9px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .dashes i.running,
  .dot.running {
    background: var(--color-signal-working);
    animation: pulse var(--motion-pulse) ease-in-out infinite;
  }

  .dot.running {
    box-shadow: var(--glow-sm) var(--color-signal-working);
  }

  .dashes i.done,
  .dot.done {
    background: var(--color-signal-done);
  }

  .dashes i.failed,
  .dot.failed {
    background: var(--color-feedback-error);
  }

  .dashes i.stopped,
  .dot.stopped {
    background: var(--color-signal-ended);
  }

  @keyframes pulse {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dashes i.running,
    .dot.running {
      animation: none;
    }
  }

  .steps {
    margin: var(--space-2) 0 var(--space-8) var(--space-24);
  }

  .more {
    align-self: flex-start;
    margin: var(--space-6) var(--space-6) 0;
    color: var(--color-brand-secondary-end);
  }

  .more:hover {
    color: var(--color-text-strong);
  }
</style>
