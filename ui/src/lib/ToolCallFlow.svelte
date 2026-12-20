<script lang="ts">
  // A tool call as a flow from top to bottom (spec 0003, D5 to D6a): what Claude called it
  // with, what a subagent did, what came back and how it ended, each a step on one line.
  // The commands of a session and the timeline both show a call this way.
  import type { Snippet } from 'svelte';
  import CodeBlock from './CodeBlock.svelte';
  import ToolCallQuestions from './ToolCallQuestions.svelte';
  import type { Locale, ToolCall, ToolField } from './bridge';
  import type { Translate } from './i18n';

  type Outcome = 'running' | 'failed' | 'succeeded';

  let {
    call,
    outcome,
    locale,
    t,
    steps,
    onOpenFile,
  }: {
    call: ToolCall;
    outcome: Outcome;
    locale: Locale;
    t: Translate;
    /** What a subagent the call started did, drawn as a step of its own. */
    steps?: Snippet;
    /** Shows a file the call names. Without it the path is only text. */
    onOpenFile?: (path: string) => void;
  } = $props();

  /** The fields of a tool's input that name one file. */
  const FILE_FIELDS = ['file_path', 'notebook_path'];
  /** A value this short and on one line stands beside its name. */
  const SHORT_VALUE = 80;
  /** The lines a block shows until the user asks for the others. */
  const FOLD_AT = 30;

  const output = $derived(call.output ?? '');

  function isShort(field: ToolField): boolean {
    return field.value.length <= SHORT_VALUE && !field.value.includes('\n');
  }

  const SECOND = 1000;
  const MINUTE = 60 * SECOND;

  /**
   * How long the call took, in seconds or, from a minute on, in minutes. The units are the
   * SI ones, which read the same in every language Tower speaks.
   */
  function durationText(millis: number): string {
    const [unit, amount] = millis >= MINUTE ? ['min', millis / MINUTE] : ['s', millis / SECOND];
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(amount);

    return `${number} ${unit}`;
  }

  const resultParts = $derived(
    [
      outcome === 'running'
        ? t('console.tool.outcome_running')
        : outcome === 'failed'
          ? t('console.tool.outcome_failed')
          : t('console.tool.succeeded'),
      call.exitCode != null ? t('console.tool.exit_code', { code: `${call.exitCode}` }) : null,
      call.durationMillis != null
        ? t('console.tool.took', { duration: durationText(call.durationMillis) })
        : null,
    ].filter((part): part is string => part !== null),
  );
</script>

{#snippet fileButton(field: ToolField)}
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
{/snippet}

<ol class="flow">
  <li class="step">
    <h3>
      {t('console.tool.called')}
      {#if call.description}<span class="aside">{call.description}</span>{/if}
    </h3>
    {#if call.questions}
      <ToolCallQuestions questions={call.questions} answers={call.answers} {t} />
    {:else}
      {#if call.mainField}
        <div class="main">
          <CodeBlock
            code={call.mainField.value}
            language={call.mainField.language}
            foldAt={FOLD_AT}
            wrapped
            {t}
          />
          {@render fileButton(call.mainField)}
        </div>
      {/if}
      {#each call.fields as field (field.name)}
        {#if isShort(field)}
          <p class="pair">
            <span class="name">{field.name}</span>
            <span class="value">{field.value}</span>
            {@render fileButton(field)}
          </p>
        {:else}
          <div class="field">
            <span class="name">{field.name}{@render fileButton(field)}</span>
            <CodeBlock code={field.value} language={field.language} foldAt={FOLD_AT} wrapped {t} />
          </div>
        {/if}
      {/each}
    {/if}
  </li>

  {#if steps}
    <li class="step">
      <h3>{t('console.tool.steps')}</h3>
      {@render steps()}
    </li>
  {/if}

  <!-- A question that was answered says all in its answers. -->
  {#if outcome !== 'running' && !(call.questions && call.answers != null)}
    <li class="step">
      <h3>
        {t('console.tool.output')}
        {#if output !== ''}
          <span class="aside">
            {t('console.tool.output_lines', { count: `${call.outputLines}` })}
          </span>
        {/if}
      </h3>
      {#if output === ''}
        <p class="note">{t('console.tool.no_output')}</p>
      {:else}
        <CodeBlock code={output} language="" foldAt={FOLD_AT} wrapped {t} />
        {#if call.outputShortened}
          <p class="note">{t('console.tool.output_shortened')}</p>
        {/if}
      {/if}
    </li>
  {/if}

  <li class="step end {outcome}">
    <h3>{t('console.tool.result')}</h3>
    <p class="result">{resultParts.join(' · ')}</p>
  </li>
</ol>

<style>
  .flow {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    max-width: 960px;
    margin: 0;
    padding: 0 0 0 var(--space-24);
    list-style: none;
  }

  .step {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    min-width: 0;
  }

  /* The point of a step: 12 pixels wide with its border, its middle 18 pixels left of the
     step. The line below runs through that middle. */
  .step::before {
    content: '';
    position: absolute;
    top: 3px;
    left: -24px;
    box-sizing: border-box;
    width: 12px;
    height: 12px;
    background: var(--color-surface-ink);
    border: 2px solid var(--color-brand-secondary);
    border-radius: var(--radius-full);
  }

  /* The line from each point down to the next one. */
  .step:not(:last-child)::after {
    content: '';
    position: absolute;
    top: 15px;
    bottom: -21px;
    left: -19px;
    width: 2px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-xs);
  }

  .end.succeeded::before {
    border-color: var(--color-feedback-success);
  }

  .end.failed::before {
    border-color: var(--color-feedback-error);
  }

  .end.running::before {
    border-color: var(--color-signal-working);
  }

  h3 {
    display: flex;
    gap: var(--space-10);
    align-items: baseline;
    margin: 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-faint);
  }

  .aside {
    min-width: 0;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-normal);
    letter-spacing: 0;
    text-transform: none;
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
  }

  .main {
    display: flex;
    gap: var(--space-8);
    align-items: flex-start;
  }

  .main > :global(.block) {
    flex: 1;
    min-width: 0;
  }

  .pair {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    margin: 0;
    font-size: var(--font-size-sm);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .name {
    display: flex;
    align-items: center;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .value {
    min-width: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    overflow-wrap: anywhere;
  }

  .note {
    margin: 0;
    color: var(--color-text-muted);
  }

  .result {
    margin: 0;
    font-size: var(--font-size-md);
  }

  .succeeded .result {
    color: var(--color-feedback-success);
  }

  .failed .result {
    color: var(--color-feedback-error);
  }

  .running .result {
    color: var(--color-signal-working);
  }

  .open-file {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 26px;
    height: 20px;
    margin-left: var(--space-6);
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .main .open-file {
    margin: var(--space-8) 0 0;
  }

  .open-file:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }
</style>
