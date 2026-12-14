<script lang="ts">
  // What Claude handed to a tool and what came back, part by part. For where a tool call is
  // shown beside something else, such as a change in the timeline (spec 0019, T4).
  import CodeBlock from './CodeBlock.svelte';
  import ToolCallQuestions from './ToolCallQuestions.svelte';
  import type { ToolCall } from './bridge';
  import type { Translate } from './i18n';

  let { call, t }: { call: ToolCall; t: Translate } = $props();
</script>

<div class="parts">
  {#if call.questions}
    <ToolCallQuestions questions={call.questions} answers={call.answers} {t} />
    {#if call.answers == null && call.output}
      <div class="part">
        <h3>{t('console.tool.output')}</h3>
        <CodeBlock code={call.output} language="" {t} />
      </div>
    {/if}
  {:else}
    {#each call.fields as field (field.name)}
      <div class="part">
        <h3>{field.name}</h3>
        <CodeBlock code={field.value} language={field.language} {t} />
      </div>
    {/each}
    <div class="part">
      <h3>{t('console.tool.output')}</h3>
      {#if call.output === null || call.output === undefined || call.output === ''}
        <p>{t('console.tool.no_output')}</p>
      {:else}
        <CodeBlock code={call.output} language="" {t} />
        {#if call.outputShortened}
          <p>{t('console.tool.output_shortened')}</p>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .parts {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 14px 16px 20px;
  }

  h3 {
    margin: 0 0 6px;
    font-family: var(--font-code);
    font-size: 12px;
    font-weight: 400;
    color: var(--color-text-muted);
  }

  p {
    margin: 0;
    color: var(--color-text-muted);
  }
</style>
