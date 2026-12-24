<script lang="ts">
  // One of Claude's questions in full, to read: its text and every option, the ones that were
  // picked with a check (spec 0047, FB13 and FB16).
  import type { Question } from './bridge';
  import type { Translate } from './i18n';
  import { isRecommended, optionName, readAnswer } from './questionText';

  let {
    question,
    answer = null,
    t,
  }: {
    question: Question;
    /** What the user answered, if they did. */
    answer?: string | null;
    t: Translate;
  } = $props();

  const given = $derived(answer === null ? { labels: [], own: '' } : readAnswer(question, answer));
</script>

{#snippet check()}
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
    <path d="M2 6.5l2.8 2.8L10 3.5" stroke="currentColor" stroke-width="1.8" />
  </svg>
{/snippet}

<div class="details">
  <p>{question.question}</p>
  <ul>
    {#if given.own !== ''}
      <li class="picked">
        {@render check()}
        <div>
          <span class="name">{t('console.question.own')}</span>
          <span class="description">{given.own}</span>
        </div>
      </li>
    {/if}
    {#each question.options as option (option.label)}
      {@const picked = given.labels.includes(option.label)}
      <li class:picked>
        {#if picked}{@render check()}{:else}<span></span>{/if}
        <div>
          <span class="name">{optionName(option.label)}</span>
          {#if isRecommended(option.label)}
            <span class="recommended">{t('console.question.recommended')}</span>
          {/if}
          <span class="description">{option.description}</span>
        </div>
      </li>
    {/each}
  </ul>
</div>

<style>
  .details {
    overflow-wrap: anywhere;
  }

  p {
    max-width: 78ch;
    margin: 0 0 var(--space-10);
    line-height: 1.6;
    color: var(--color-text-normal);
    white-space: pre-line;
  }

  ul {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 12px 1fr;
    gap: var(--space-10);
  }

  li svg {
    margin-top: var(--space-4);
    color: var(--color-feedback-success);
  }

  .name {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .picked .name {
    color: var(--color-text-strong);
  }

  .recommended {
    margin-left: var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-feedback-success);
  }

  .description {
    display: block;
    font-size: var(--font-size-sm);
    line-height: 1.5;
    color: var(--color-text-faint);
    white-space: pre-line;
  }

  .picked .description {
    color: var(--color-text-muted);
  }
</style>
