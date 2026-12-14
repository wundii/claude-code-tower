<script lang="ts">
  // One tool call in full, as the detail of the commands of a session: everything Claude
  // handed to the tool and what came back. From here the user steps to the calls before and
  // after; Escape leads back to the conversation.
  import CodeBlock from './CodeBlock.svelte';
  import ToolCallQuestions from './ToolCallQuestions.svelte';
  import type { ToolCall } from './bridge';
  import type { Translate } from './i18n';
  import type { SessionsState } from './sessions.svelte';

  let {
    sessions,
    t,
    onOpenFile,
  }: {
    sessions: SessionsState;
    t: Translate;
    /** Shows a file the call names. Without it the path is only text. */
    onOpenFile?: (path: string) => void;
  } = $props();

  /** The fields of a tool's input that name one file. */
  const FILE_FIELDS = ['file_path', 'notebook_path'];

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
  /** The view stays at the newest step, until the user scrolls away from it. */
  let following = $state(true);

  /** Whether the newest step is in sight, give or take a line. */
  function newestInSight(): boolean {
    const newest = stepList?.lastElementChild;
    const body = stepList?.closest('.body');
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

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') sessions.showToolCall(null);
  }
</script>

<svelte:window onkeydown={onKeydown} />

<section class="view" aria-label={entry?.kind === 'tool' ? entry.name : undefined}>
  <header>
    {#if entry?.kind === 'tool'}
      <h2>{entry.name}</h2>
      {#if outcome === 'running'}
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

  <!-- Another call gets a new element, so it fades in. -->
  {#key sessions.toolCallId}
    <div class="body" onscroll={() => (following = newestInSight())}>
      {#if steps.length > 0}
        <div class="part">
          <h3>{t('console.tool.steps')}</h3>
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
        </div>
      {/if}

      {#if call?.questions}
        <div class="part">
          <ToolCallQuestions questions={call.questions} answers={call.answers} {t} />
        </div>
        <!-- Without answers the output says why: declined, or failed. -->
        {#if call.answers == null && call.output}
          <div class="part">
            <h3>{t('console.tool.output')}</h3>
            <CodeBlock code={call.output} language="" {t} />
          </div>
        {/if}
      {:else if call}
        {#each call.fields as field (field.name)}
          <div class="part">
            <h3>
              {field.name}
              {#if onOpenFile && FILE_FIELDS.includes(field.name)}
                <button
                  type="button"
                  class="open-file"
                  aria-label={t('file.open', { path: field.value })}
                  title={t('file.open', { path: field.value })}
                  onclick={() => onOpenFile(field.value)}
                >
                  <svg aria-hidden="true" width="16" height="12" viewBox="0 0 16 12" fill="none">
                    <path
                      d="M1 6s2.6-4.5 7-4.5S15 6 15 6s-2.6 4.5-7 4.5S1 6 1 6z"
                      stroke="currentColor"
                      stroke-width="1.3"
                    />
                    <circle cx="8" cy="6" r="2" stroke="currentColor" stroke-width="1.3" />
                  </svg>
                </button>
              {/if}
            </h3>
            <CodeBlock code={field.value} language={field.language} {t} />
          </div>
        {/each}

        <div class="part">
          <h3>{t('console.tool.output')}</h3>
          {#if call.output === null || call.output === undefined}
            <p>{outcome === 'running' ? t('console.tool.running') : t('console.tool.no_output')}</p>
          {:else if call.output === ''}
            <p>{t('console.tool.no_output')}</p>
          {:else}
            <CodeBlock code={call.output} language="" {t} />
            {#if call.outputShortened}
              <p>{t('console.tool.output_shortened')}</p>
            {/if}
          {/if}
        </div>
      {:else if loaded && steps.length === 0}
        <p>{t('console.tool.unknown')}</p>
      {/if}
    </div>
  {/key}
</section>

<style>
  .open-file {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 20px;
    margin-left: 6px;
    padding: 0;
    vertical-align: middle;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 5px;
    cursor: pointer;
  }

  .open-file:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .steps {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-family: var(--font-code);
    font-size: 12.5px;
  }

  .steps li {
    display: flex;
    gap: 10px;
    align-items: baseline;
    padding: 5px 12px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-left: 2px solid var(--color-signal-done);
    border-radius: 6px;
  }

  .steps li.running {
    border-left-color: var(--color-signal-working);
  }

  .steps li.failed {
    border-left-color: var(--color-feedback-error);
  }

  .steps li.text {
    font-family: var(--font-text, inherit);
    font-size: 13.5px;
    color: var(--color-text-normal);
    background: none;
    border-color: transparent;
    border-left-color: var(--color-surface-line-strong);
  }

  .step-name {
    flex: none;
    font-weight: 600;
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
    gap: 10px;
    min-height: 48px;
    padding: 0 28px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 28px;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 6px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.35;
  }

  .back {
    padding: 0 12px 0 10px;
  }

  .stop-task {
    padding: 0 12px;
    font-size: 12.5px;
    color: var(--color-feedback-error);
    border-color: color-mix(in srgb, var(--color-feedback-error) 55%, transparent);
  }

  .stop-task .square {
    width: 8px;
    height: 8px;
    background: currentColor;
    border-radius: 2px;
  }

  .step {
    width: 30px;
    padding: 0;
  }

  h2 {
    margin: 0 0 0 6px;
    font-family: var(--font-code);
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .outcome {
    font-family: var(--font-code);
    font-size: 12px;
  }

  .running {
    color: var(--color-signal-working);
  }

  .failed {
    color: var(--color-feedback-error);
  }

  .position {
    margin-left: auto;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-height: 0;
    padding: 20px 28px 28px;
    overflow-y: auto;
    user-select: text;
    animation: arrive 200ms ease-out both;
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
    gap: 6px;
    max-width: 960px;
  }

  h3 {
    margin: 0;
    font-family: var(--font-code);
    font-size: 12px;
    font-weight: 500;
    color: var(--color-text-muted);
  }

  p {
    margin: 0;
    color: var(--color-text-muted);
  }
</style>
