<script lang="ts">
  // The work beside the turn as one button with a count per kind, and above it on a click a
  // list of every piece with how far it is, how long it runs and a way to stop it (spec 0033).
  import type { BackgroundTask, Entry, Locale } from './bridge';
  import type { Translate } from './i18n';
  import { MOTION_FAST, pop } from './motion';
  import { clockText } from './turnClock';
  import {
    byKind,
    callOf,
    COUNT_ORDER,
    COUNT_TEXT,
    GROUP_TEXT,
    LIST_ORDER,
    workflowShare,
    type WorkKind,
  } from './backgroundWork';
  import { tokenText } from './workflowView';

  let {
    tasks,
    conversation,
    t,
    locale = 'de',
    since,
    onShow,
    onStop,
    now = () => Date.now() / 1000,
  }: {
    /** The work beside the turn of the session. */
    tasks: BackgroundTask[];
    /** The conversation of the session: it knows the calls that started the work. */
    conversation: Entry[];
    t: Translate;
    /** For the number of tokens. */
    locale?: Locale;
    /** Since when the window knows a piece of work, in seconds since 1970. */
    since: (task: BackgroundTask) => number;
    /** Shows the tool call that started a piece of work. */
    onShow: (callId: string) => void;
    onStop: (taskId: string) => void;
    /** The time in seconds since 1970. Tests hand in a fixed one. */
    now?: () => number;
  } = $props();

  let open = $state(false);
  let seconds = $state(0);

  const counts = $derived(byKind(tasks, COUNT_ORDER));
  const groups = $derived(byKind(tasks, LIST_ORDER));

  // The running times count on once a second, as long as they are in sight (HL3).
  $effect(() => {
    if (!open) return;

    const tick = () => (seconds = now());
    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  });

  // Once the last piece of work is over there is nothing to list (HL1).
  $effect(() => {
    if (tasks.length === 0) open = false;
  });

  function countOf(kind: WorkKind, many: BackgroundTask[]): string {
    const { one, many: more } = COUNT_TEXT[kind];

    return t(many.length === 1 ? one : more, { count: `${many.length}` });
  }

  /** The state of the one workflow behind its count, as `3/7` (HZ3). */
  function shareOf(kind: WorkKind, many: BackgroundTask[]): string | null {
    if (kind !== 'workflow' || many.length !== 1) return null;

    return workflowShare(callOf(conversation, many[0]!)?.workflow);
  }

  function onKeydown(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;

    // Meant for the list, not for the view it stands in.
    event.stopPropagation();
    open = false;
  }
</script>

<svelte:window onkeydowncapture={onKeydown} />

{#snippet icon(kind: WorkKind)}
  <svg class="icon {kind}" aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
    {#if kind === 'shell'}
      <path d="M2.5 3.5h11v9h-11z" />
      <path d="M5 7l2 1.5L5 10M8.5 10.5H11" />
    {:else if kind === 'agent'}
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3.5 13.5c.6-2.6 2.4-4 4.5-4s3.9 1.4 4.5 4" />
    {:else if kind === 'workflow'}
      <circle cx="3.5" cy="8" r="1.8" />
      <circle cx="12.5" cy="4" r="1.8" />
      <circle cx="12.5" cy="12" r="1.8" />
      <path d="M5.3 7.3l5.4-2.6M5.3 8.7l5.4 2.6" />
    {:else}
      <circle cx="8" cy="8" r="5" />
      <path d="M5.5 8h5" />
    {/if}
  </svg>
{/snippet}

{#snippet progress(task: BackgroundTask, kind: WorkKind)}
  {@const call = callOf(conversation, task)}
  {#if kind === 'workflow' && call?.workflow && call.workflow.agents.length > 0}
    {@const workflow = call.workflow}
    {@const phase = workflow.phases.find((candidate) => candidate.index === workflow.phase)}
    <span class="dashes" aria-hidden="true">
      {#each workflow.agents as agent (agent.index)}
        <i class={agent.state}></i>
      {/each}
    </span>
    {t('background.workflow_done', {
      done: `${workflow.finished}`,
      all: `${workflow.agents.length}`,
    })}
    {#if phase}
      · {t('workflow.phase', { number: `${phase.index}`, title: phase.title })}
    {/if}
  {:else if kind === 'agent' && call && call.steps.length > 0}
    {@const step = call.steps.at(-1)!}
    {#if step.name}<b>{step.name}</b>{/if}
    {step.summary}
  {/if}
{/snippet}

<div class="background">
  {#if open}
    <div class="backdrop" role="presentation" onclick={() => (open = false)}></div>
    <div
      class="list"
      role="dialog"
      aria-label={t('background.title')}
      transition:pop={{ duration: MOTION_FAST }}
    >
      {#each groups as group (group.kind)}
        <h3>
          {@render icon(group.kind)}
          {t(GROUP_TEXT[group.kind])} · {group.tasks.length}
        </h3>
        <ul>
          {#each group.tasks as task (task.id)}
            {@const call = callOf(conversation, task)}
            {@const tokens = call?.workflow?.tokens ?? call?.tokens ?? 0}
            <li class="task">
              <span class="pulse" aria-hidden="true"></span>
              {#if call !== null}
                <!-- The call that started it is known: a click shows it (HL5). -->
                <button
                  type="button"
                  class="what open"
                  title={t('console.tool.open', { name: task.description })}
                  onclick={() => {
                    open = false;
                    onShow(call.id);
                  }}
                >
                  {task.description}
                </button>
              {:else}
                <span class="what">{task.description}</span>
              {/if}
              <span class="state">{@render progress(task, group.kind)}</span>
              <!-- An agent or a workflow shows what it used instead of how long it runs (HT1). -->
              <span class="runtime">
                {tokens > 0
                  ? t('workflow.tokens', { count: tokenText(tokens, locale) })
                  : clockText(seconds - since(task))}
              </span>
              <button
                type="button"
                class="stop-task"
                aria-label={t('background.stop', { description: task.description })}
                title={t('background.stop', { description: task.description })}
                onclick={() => onStop(task.id)}
              >
                <span class="square" aria-hidden="true"></span>
              </button>
            </li>
          {/each}
        </ul>
      {/each}
    </div>
  {/if}

  <button
    type="button"
    class="counts"
    aria-haspopup="dialog"
    aria-expanded={open}
    onclick={() => {
      seconds = now();
      open = !open;
    }}
  >
    <span class="title">{t('background.title')}</span>
    {#each counts as group (group.kind)}
      {@const share = shareOf(group.kind, group.tasks)}
      <span class="count">
        {@render icon(group.kind)}
        {countOf(group.kind, group.tasks)}
        {#if share !== null}<span class="share">{share}</span>{/if}
      </span>
    {/each}
    <svg class="caret" class:open aria-hidden="true" width="9" height="6" viewBox="0 0 10 6">
      <path d="M1 5l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.5" />
    </svg>
  </button>
</div>

<style>
  .background {
    position: relative;
    flex: none;
    margin-left: auto;
  }

  .counts {
    display: inline-flex;
    gap: var(--space-16);
    align-items: center;
    height: 28px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    white-space: nowrap;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    cursor: pointer;
    transition:
      border-color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  .counts:hover,
  .counts:focus-visible,
  .counts[aria-expanded='true'] {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  .title {
    color: var(--color-text-faint);
  }

  .count {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
  }

  .share {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .caret {
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  .caret.open {
    transform: rotate(180deg);
  }

  .icon {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .icon.shell {
    color: var(--color-signal-your-turn);
  }

  .icon.agent {
    color: var(--color-brand-secondary);
  }

  .icon.workflow {
    color: var(--color-brand-primary);
  }

  .icon.other {
    color: var(--color-text-muted);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
  }

  .list {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    z-index: 5;
    width: min(760px, calc(100vw - 80px));
    max-height: 360px;
    padding: var(--space-8) var(--space-10);
    overflow-y: auto;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    transform-origin: bottom right;
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent),
      var(--shadow-menu);
  }

  h3 {
    display: flex;
    gap: var(--space-6);
    align-items: center;
    margin: var(--space-10) var(--space-6) var(--space-4);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.04em;
    color: var(--color-text-faint);
    text-transform: uppercase;
  }

  h3:first-child {
    margin-top: var(--space-2);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .task {
    display: grid;
    grid-template-columns: 8px minmax(0, 200px) minmax(0, 1fr) 54px 20px;
    gap: var(--space-10);
    align-items: center;
    min-height: 28px;
    padding: 0 var(--space-6);
    font-size: var(--font-size-sm);
    border-radius: var(--radius-md);
  }

  .task:hover {
    background: var(--color-surface-hover);
  }

  .what {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-strong);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .open {
    padding: 0;
    font: inherit;
    text-align: left;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .open:hover,
  .open:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
    outline: none;
  }

  .state {
    display: flex;
    gap: var(--space-6);
    align-items: center;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .state b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-normal);
  }

  .dashes {
    display: inline-flex;
    flex: none;
    gap: var(--space-2);
  }

  .dashes i {
    width: 10px;
    height: 4px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-xs);
  }

  .dashes i.running {
    background: var(--color-signal-working);
  }

  .dashes i.done {
    background: var(--color-signal-done);
  }

  .dashes i.failed {
    background: var(--color-feedback-error);
  }

  .dashes i.stopped {
    background: var(--color-signal-ended);
  }

  .runtime {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-faint);
    text-align: right;
  }

  .pulse {
    width: 8px;
    height: 8px;
    background: var(--color-signal-working);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) var(--color-signal-working);
    animation: pulse var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  /* Stops this one piece of work; the turn goes on. */
  .stop-task {
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    color: var(--color-text-faint);
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      color var(--motion-fast) var(--ease),
      background var(--motion-fast) var(--ease);
  }

  .stop-task:hover,
  .stop-task:focus-visible {
    color: var(--color-feedback-error);
    background: color-mix(in srgb, var(--color-feedback-error) var(--tint-soft), transparent);
    outline: none;
  }

  .stop-task .square {
    width: 8px;
    height: 8px;
    background: currentColor;
    border-radius: var(--radius-xs);
  }

  @media (prefers-reduced-motion: reduce) {
    .pulse {
      animation: none;
    }
  }
</style>
