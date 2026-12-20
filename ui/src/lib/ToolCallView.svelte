<script lang="ts">
  // One tool call in full, as the detail of the commands of a session: everything Claude
  // handed to the tool and what came back. From here the user steps to the calls before and
  // after; Escape leads back to the conversation.
  import ToolCallFlow from './ToolCallFlow.svelte';
  import WorkflowPanel from './WorkflowPanel.svelte';
  import type { Locale, Step, ToolCall, WorkflowAgent } from './bridge';
  import type { Translate } from './i18n';
  import type { SessionsState } from './sessions.svelte';
  import { STATUS_TEXT, tokenText } from './workflowView';

  let {
    sessions,
    locale = 'de',
    t,
    onOpenFile,
  }: {
    sessions: SessionsState;
    /** For numbers and durations. */
    locale?: Locale;
    t: Translate;
    /** Shows a file the call names. Without it the path is only text. */
    onOpenFile?: (path: string) => void;
  } = $props();

  const ids = $derived(sessions.toolCallIds);
  const position = $derived(ids.indexOf(sessions.toolCallId ?? ''));
  // The line of the conversation knows whether the tool still runs.
  const entry = $derived(
    sessions.conversation.find(
      (candidate) => candidate.kind === 'tool' && candidate.id === sessions.toolCallId,
    ),
  );
  const outcome = $derived(entry?.kind === 'tool' ? entry.outcome : 'succeeded');
  /** What the subagent did that this call started, as far as Tower saw it. */
  const steps = $derived(entry?.kind === 'tool' ? entry.steps : []);
  /** The subagent this call started, while it runs. It can be stopped alone. */
  const task = $derived(entry?.kind === 'tool' ? entry.task : null);
  /** The workflow this call started, if it started one (spec 0032). */
  const workflow = $derived(entry?.kind === 'tool' ? (entry.workflow ?? null) : null);

  /** The steps of the unfolded agent of the workflow, once read; `null` if they are unknown. */
  let agentSteps = $state<{ agent: string; steps: Step[] | null } | null>(null);

  // Reads the steps of the unfolded agent, and again whenever the workflow moves on.
  $effect(() => {
    const id = sessions.toolCallId;
    const agent = sessions.workflowAgent;
    void workflow;
    if (id === null || agent === null || workflow === null) return;

    void sessions.loadWorkflowSteps(id, agent).then((steps) => {
      if (sessions.toolCallId !== id || sessions.workflowAgent !== agent) return;
      agentSteps = { agent, steps };
    });
  });

  let call = $state<ToolCall | null>(null);
  let loaded = $state(false);

  // Reads the call when another one is shown, and again when it ends.
  $effect(() => {
    const id = sessions.toolCallId;
    void outcome;
    if (id === null) return;

    void sessions.loadToolCall(id).then((found) => {
      // The user may have stepped on in the meantime.
      if (sessions.toolCallId !== id) return;
      call = found;
      loaded = true;
    });
  });

  let stepList = $state<HTMLOListElement>();
  let agentStepList = $state<HTMLOListElement>();
  /** The view stays at the newest step, until the user scrolls away from it. */
  let following = $state(true);

  /** Whether the newest step is in sight, give or take a line. */
  function newestInSight(): boolean {
    const newest = (stepList ?? agentStepList)?.lastElementChild;
    const body = (stepList ?? agentStepList)?.closest('.body');
    if (!newest || !body) return true;

    return newest.getBoundingClientRect().top <= body.getBoundingClientRect().bottom + 40;
  }

  // Another call is followed from its start.
  $effect(() => {
    void sessions.toolCallId;
    following = true;
  });

  // While the subagent works, what it does last stays in sight.
  $effect(() => {
    void steps.length;
    if (outcome !== 'running' || !following) return;

    stepList?.lastElementChild?.scrollIntoView?.({ block: 'nearest' });
  });

  // While the unfolded agent works, what it does last stays in sight, too.
  $effect(() => {
    void agentSteps;
    const agent = workflow?.agents.find((known) => known.agentId === sessions.workflowAgent);
    if (agent?.state !== 'running' || !following) return;

    agentStepList?.lastElementChild?.scrollIntoView?.({ block: 'nearest' });
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') sessions.showToolCall(null);
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet agentSteps_(agent: WorkflowAgent)}
  {@const known = agentSteps && agentSteps.agent === agent.agentId ? agentSteps.steps : undefined}
  {#if known === null}
    <p class="agent-note">{t('workflow.steps.unknown')}</p>
  {:else if known?.length === 0}
    <p class="agent-note">{t('workflow.steps.none')}</p>
  {:else if known}
    <ol class="steps" bind:this={agentStepList}>
      {#each known as step, index (index)}
        <li class={step.outcome} class:text={!step.name}>
          {#if step.name}
            <span class="step-name">{step.name}</span>
          {/if}
          <span class="step-summary">{step.summary}</span>
          {#if step.outcome === 'running'}
            <span class="step-outcome">{t('console.tool.running')}</span>
          {:else if step.outcome === 'failed'}
            <span class="step-outcome">{t('console.tool.failed')}</span>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
{/snippet}

{#snippet stepList_()}
  <ol class="steps" bind:this={stepList}>
    {#each steps as step, index (index)}
      <li class={step.outcome} class:text={!step.name}>
        {#if step.name}
          <span class="step-name">{step.name}</span>
        {/if}
        <span class="step-summary">{step.summary}</span>
        {#if step.outcome === 'running'}
          <span class="step-outcome">{t('console.tool.running')}</span>
        {:else if step.outcome === 'failed'}
          <span class="step-outcome">{t('console.tool.failed')}</span>
        {/if}
      </li>
    {/each}
  </ol>
{/snippet}

<section class="view" aria-label={entry?.kind === 'tool' ? entry.name : undefined}>
  <header>
    {#if entry?.kind === 'tool'}
      <h2>{entry.name}</h2>
      {#if workflow}
        <span class="workflow-name">{workflow.name}</span>
        <span class="outcome {workflow.status}">{t(STATUS_TEXT[workflow.status])}</span>
        {#if workflow.status === 'running' && workflow.taskId}
          {@const workflowTask = workflow.taskId}
          <button
            class="stop-task"
            type="button"
            onclick={() => void sessions.stopTask(workflowTask)}
          >
            <span class="square" aria-hidden="true"></span>
            {t('workflow.stop')}
          </button>
        {/if}
      {:else if outcome === 'running'}
        <span class="outcome running">{t('console.tool.running')}</span>
      {:else if outcome === 'failed'}
        <span class="outcome failed">{t('console.tool.failed')}</span>
      {/if}
      {#if task}
        <button class="stop-task" type="button" onclick={() => void sessions.stopTask(task)}>
          <span class="square" aria-hidden="true"></span>
          {t('console.tool.stop_task')}
        </button>
      {/if}
    {/if}

    <span class="position">
      {t('console.tool.position', { position: `${position + 1}`, count: `${ids.length}` })}
    </span>
    <button
      class="step"
      type="button"
      title={t('console.tool.previous')}
      aria-label={t('console.tool.previous')}
      disabled={position <= 0}
      onclick={() => sessions.stepToolCall(-1)}
    >
      <svg aria-hidden="true" width="12" height="7" viewBox="0 0 12 7" fill="none">
        <path d="M1 6l5-5 5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
    <button
      class="step"
      type="button"
      title={t('console.tool.next')}
      aria-label={t('console.tool.next')}
      disabled={position >= ids.length - 1}
      onclick={() => sessions.stepToolCall(1)}
    >
      <svg aria-hidden="true" width="12" height="7" viewBox="0 0 12 7" fill="none">
        <path d="M1 1l5 5 5-5" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
  </header>
  {#if workflow}
    <!-- What the workflow has done so far, in numbers (WB2). -->
    <div class="stats">
      <span>
        {t('workflow.stats.agents')}
        <b>{workflow.finished}/{workflow.agents.length}</b>
      </span>
      {#if workflow.phases.length > 0 && workflow.phase != null}
        <span>{t('workflow.stats.phase')} <b>{workflow.phase}/{workflow.phases.length}</b></span>
      {/if}
      <span>{t('workflow.stats.calls')} <b>{workflow.toolCalls}</b></span>
      {#if workflow.tokens > 0}
        <span>
          {t('workflow.stats.tokens')}
          <b>{tokenText(workflow.tokens, locale)}</b>
        </span>
      {/if}
    </div>
  {/if}

  <!-- Another call gets a new element, so it fades in. -->
  {#key sessions.toolCallId}
    <div class="body" onscroll={() => (following = newestInSight())}>
      {#if workflow && entry?.kind === 'tool'}
        <WorkflowPanel
          name={entry.name}
          {workflow}
          mode="commands"
          {locale}
          {t}
          openAgent={sessions.workflowAgent}
          onAgent={(agent) => sessions.toggleWorkflowAgent(agent)}
          steps={agentSteps_}
        />
      {/if}
      {#if call}
        <ToolCallFlow
          {call}
          {outcome}
          {locale}
          {t}
          {onOpenFile}
          steps={steps.length > 0 ? stepList_ : undefined}
        />
      {:else if steps.length > 0}
        <div class="part">
          <h3>{t('console.tool.steps')}</h3>
          {@render stepList_()}
        </div>
      {:else if loaded && !workflow}
        <p>{t('console.tool.unknown')}</p>
      {/if}
    </div>
  {/key}
</section>

<style>
  .steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .steps li {
    display: flex;
    gap: var(--space-10);
    align-items: baseline;
    padding: var(--space-6) var(--space-12);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-left: 2px solid var(--color-signal-done);
    border-radius: var(--radius-md);
  }

  .steps li.running {
    border-left-color: var(--color-signal-working);
  }

  .steps li.failed {
    border-left-color: var(--color-feedback-error);
  }

  .steps li.text {
    font-family: var(--font-text, inherit);
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
    background: none;
    border-color: transparent;
    border-left-color: var(--color-surface-line-strong);
  }

  .step-name {
    flex: none;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .step-summary {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--color-text-muted);
  }

  .text .step-summary {
    color: var(--color-text-normal);
  }

  .step-outcome {
    flex: none;
    color: var(--color-signal-working);
  }

  .failed .step-outcome {
    color: var(--color-feedback-error);
  }

  .view {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--space-10);
    min-height: 48px;
    padding: 0 var(--space-24);
    border-bottom: 1px solid var(--color-surface-line);
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-8);
    height: 28px;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }

  .back {
    padding: 0 var(--space-12) 0 var(--space-10);
  }

  .stop-task {
    flex: none;
    padding: 0 var(--space-12);
    white-space: nowrap;
    font-size: var(--font-size-sm);
    color: var(--color-feedback-error);
    border-color: color-mix(in srgb, var(--color-feedback-error) var(--tint-strong), transparent);
  }

  .stop-task .square {
    width: 8px;
    height: 8px;
    background: currentColor;
    border-radius: var(--radius-xs);
  }

  .step {
    width: 30px;
    padding: 0;
  }

  .workflow-name {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .outcome.completed {
    color: var(--color-signal-done);
  }

  .outcome.stopped {
    color: var(--color-signal-ended);
  }

  .stats {
    flex: none;
    display: flex;
    gap: var(--space-16);
    padding: var(--space-8) var(--space-24);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .stats b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .agent-note {
    font-size: var(--font-size-sm);
  }

  h2 {
    margin: 0 0 0 var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .outcome {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .running {
    color: var(--color-signal-working);
  }

  .failed {
    color: var(--color-feedback-error);
  }

  .position {
    margin-left: auto;
    white-space: nowrap;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    min-height: 0;
    padding: var(--space-20) var(--space-24) var(--space-24);
    overflow-y: auto;
    user-select: text;
    animation: arrive var(--motion-fast) var(--ease) both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  .part {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    max-width: 960px;
  }

  h3 {
    margin: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  p {
    margin: 0;
    color: var(--color-text-muted);
  }
</style>
