<script lang="ts">
  // One use of a tool by Claude, as one line. A click shows the call in full. While the tool
  // runs, a light moves along the line's lower edge; when it ends while the user watches, the
  // line lights up once. A call that wrote a page (an HTML file) has a button beside the line
  // that opens the page in the browser (spec 0003, Z6).
  import { untrack } from 'svelte';
  import { openPage } from './links';
  import type { Step, ToolOutcome } from './bridge';
  import type { Translate } from './i18n';
  import SkillName from './SkillName.svelte';

  let {
    name,
    summary,
    outcome,
    steps = [],
    page,
    t,
    onOpen,
  }: {
    name: string;
    summary: string;
    outcome: ToolOutcome;
    /** What the subagent did that this call started. Empty for other tools. */
    steps?: Step[];
    /** The path of the page this call wrote, if it wrote one. */
    page?: string | null;
    t: Translate;
    onOpen: () => void;
  } = $props();

  // Tools that were already over when the line was drawn do not light up.
  const drawnWhileRunning = untrack(() => outcome === 'running');
  const justEnded = $derived(drawnWhileRunning && outcome !== 'running');

  /** A call of a skill: which one, and what it was given. */
  const skill = $derived.by(() => {
    if (name !== 'Skill' || summary === '') return null;

    const [called = '', ...given] = summary.split(' ');
    return { called, given: given.join(' ') };
  });

  /** What the subagent is doing right now, or did last. */
  const lastStep = $derived(steps.at(-1));
</script>

<div class="line">
  <button
    class="tool {outcome}"
    class:just-ended={justEnded}
    type="button"
    title={t('console.tool.open', { name })}
    onclick={onOpen}
  >
    <span class="name">{name}</span>
    {#if skill}
      <SkillName name={skill.called} />
      <span class="summary">{skill.given}</span>
    {:else}
      <span class="summary">{summary}</span>
    {/if}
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
  {#if page && outcome === 'succeeded'}
    <button
      class="browse"
      type="button"
      title={t('console.tool.browse')}
      aria-label={t('console.tool.browse')}
      onclick={() => openPage(page)}
    >
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.3" />
        <path
          d="M1.8 8h12.4M8 1.800c2 1.900 2.900 3.900 2.900 6.200S10 12.300 8 14.200C6 12.300 5.100 10.300 5.100 8S6 3.700 8 1.800z"
          stroke="currentColor"
          stroke-width="1.3"
        />
      </svg>
    </button>
  {/if}
</div>

<style>
  .line {
    display: flex;
    gap: var(--space-6);
    width: 100%;
    max-width: var(--conversation-width);
  }

  .browse {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    color: var(--color-text-muted);
    cursor: pointer;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  .browse:hover {
    color: var(--color-brand-secondary-end);
    border-color: var(--color-brand-secondary);
  }

  .tool {
    --state: var(--color-signal-done);

    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-10);
    min-width: 0;
    min-height: 30px;
    padding: 0 var(--space-12);
    text-align: left;
    color: inherit;
    cursor: pointer;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    white-space: nowrap;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
    animation: slide var(--motion-medium) both;
  }

  .tool.running {
    --state: var(--color-signal-working);
  }

  .tool.failed {
    --state: var(--color-feedback-error);
  }

  .tool.just-ended {
    animation: lit var(--motion-pulse) var(--ease) both;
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
    gap: var(--space-10);
    min-width: 0;
    margin-left: auto;
  }

  .steps + .outcome {
    margin-left: 0;
  }

  .count {
    flex: none;
    padding: 0 var(--space-8);
    color: var(--color-signal-background);
    border: 1px solid
      color-mix(in srgb, var(--color-signal-background) var(--tint-line), transparent);
    border-radius: var(--radius-full);
  }

  .last {
    min-width: 0;
    overflow: hidden;
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .last b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .name {
    flex: none;
    font-weight: var(--font-weight-strong);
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
    text-shadow: var(--glow-sm) var(--state);
  }

  .progress {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--state), transparent) no-repeat;
    background-size: 50% 100%;
    animation: run var(--motion-breath) ease-in-out infinite;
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
