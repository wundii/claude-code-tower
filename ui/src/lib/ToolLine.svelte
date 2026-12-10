<script lang="ts">
  // One use of a tool by Claude, as one line. A click shows the call in full. While the tool
  // runs, a light moves along the line's lower edge; when it ends while the user watches, the
  // line lights up once.
  import { untrack } from 'svelte';
  import type { Step, ToolOutcome } from './bridge';
  import type { Translate } from './i18n';

  let {
    name,
    summary,
    outcome,
    steps = [],
    t,
    onOpen,
  }: {
    name: string;
    summary: string;
    outcome: ToolOutcome;
    /** What the subagent did that this call started. Empty for other tools. */
    steps?: Step[];
    t: Translate;
    onOpen: () => void;
  } = $props();

  // Tools that were already over when the line was drawn do not light up.
  const drawnWhileRunning = untrack(() => outcome === 'running');
  const justEnded = $derived(drawnWhileRunning && outcome !== 'running');

  /** What the subagent is doing right now, or did last. */
  const lastStep = $derived(steps.at(-1));
</script>

<button
  class="tool {outcome}"
  class:just-ended={justEnded}
  type="button"
  title={t('console.tool.open', { name })}
  onclick={onOpen}
>
  <span class="name">{name}</span>
  <span class="summary">{summary}</span>
  {#if lastStep}
    <!-- A subagent: how much it has done and what it is at. -->
    <span class="steps">
      <span class="count">{t('console.tool.step_count', { count: `${steps.length}` })}</span>
      {#if outcome === 'running'}
        <span class="last">
          {#if lastStep.name}<b>{lastStep.name}</b>{/if}
          {lastStep.summary}
        </span>
      {/if}
    </span>
  {/if}
  {#if outcome === 'running'}
    <span class="outcome">{t('console.tool.running')}</span>
    <span class="progress" aria-hidden="true"></span>
  {:else if outcome === 'failed'}
    <span class="outcome">{t('console.tool.failed')}</span>
  {/if}
  <svg class="more" aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
    <path d="M1 1l5 5-5 5" stroke="currentColor" stroke-width="1.6" />
  </svg>
</button>

<style>
  .tool {
    --state: var(--color-signal-done);

    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: var(--conversation-width);
    min-height: 30px;
    padding: 0 12px;
    text-align: left;
    color: inherit;
    cursor: pointer;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 12.5px;
    white-space: nowrap;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: 6px;
    animation: slide 300ms both;
  }

  .tool.running {
    --state: var(--color-signal-working);
  }

  .tool.failed {
    --state: var(--color-feedback-error);
  }

  .tool.just-ended {
    animation: lit 1200ms ease-out both;
  }

  @keyframes slide {
    from {
      opacity: 0;
      transform: translateX(-10px);
    }
  }

  @keyframes lit {
    from {
      background: color-mix(in srgb, var(--state) 40%, var(--color-surface-panel));
    }
  }

  .tool:hover {
    border-color: var(--color-brand-secondary);
  }

  .more {
    flex: none;
    color: var(--color-text-faint);
  }

  .tool:hover .more {
    color: var(--color-text-strong);
  }

  .outcome + .progress + .more,
  .outcome + .more {
    margin-left: 0;
  }

  .summary + .more,
  .steps + .more {
    margin-left: auto;
  }

  .steps {
    display: flex;
    flex: 0 1 auto;
    gap: 10px;
    min-width: 0;
    margin-left: auto;
  }

  .steps + .outcome {
    margin-left: 0;
  }

  .count {
    flex: none;
    padding: 0 7px;
    color: var(--color-signal-background);
    border: 1px solid color-mix(in srgb, var(--color-signal-background) 45%, transparent);
    border-radius: 999px;
  }

  .last {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .last b {
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .name {
    flex: none;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .summary {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
  }

  .outcome {
    flex: none;
    margin-left: auto;
    color: var(--state);
    text-shadow: 0 0 10px var(--state);
  }

  .progress {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--state), transparent) no-repeat;
    background-size: 50% 100%;
    animation: run 1800ms ease-in-out infinite;
  }

  @keyframes run {
    from {
      background-position: -100% 0;
    }

    to {
      background-position: 200% 0;
    }
  }
</style>
