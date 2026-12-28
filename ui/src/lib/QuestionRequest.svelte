<script lang="ts">
  // Claude's questions as they stand in the conversation (spec 0047, FB10 and FB12 to FB16).
  // The user answers them on the stage; here is what was answered, a small stage of its own:
  // the slanted sheet with the number of answers, beside it a line for each question.
  import Button from './Button.svelte';
  import type { Answer, Question } from './bridge';
  import type { Translate } from './i18n';
  import QuestionDetails from './QuestionDetails.svelte';
  import { answerText } from './questionText';

  let {
    questions,
    answer,
    t,
    query = '',
    place,
    onBack,
  }: {
    questions: Question[];
    answer: Answer;
    t: Translate;
    /** What the search looks for, if this is its current hit: the questions with it open. */
    query?: string;
    /** The place of the questions in the conversation, for the search. */
    place?: number;
    /** Brings the stage back for open questions. Without it they are only shown. */
    onBack?: () => void;
  } = $props();

  /** The question the user opened. */
  let shown = $state<number | null>(null);

  const answers = $derived(answer.kind === 'given' ? answer.answers : null);

  function isFound(question: Question): boolean {
    const wanted = query.trim().toLowerCase();
    if (wanted === '') return false;

    return [
      question.question,
      ...question.options.flatMap((option) => [option.label, option.description]),
    ].some((text) => text.toLowerCase().includes(wanted));
  }
</script>

<div class="questions" data-entry={place}>
  {#if answer.kind === 'open' && onBack}
    <div class="waiting">
      <span class="lamp" aria-hidden="true"></span>
      <span>{t('console.question.waiting')}</span>
      <Button class="back" variant="urgent" onclick={onBack}>{t('console.question.back')}</Button>
    </div>
    {#each questions as question, index (index)}
      {#if isFound(question)}
        <div class="plain"><QuestionDetails {question} {t} /></div>
      {/if}
    {/each}
  {:else if answer.kind === 'open'}
    {#each questions as question, index (index)}
      <div class="plain"><QuestionDetails {question} {t} /></div>
    {/each}
  {:else}
    <div class="small-stage" class:dropped={answers === null}>
      <div class="sheet">
        <span class="count">{questions.length}</span>
        {questions.length === 1 ? t('console.question.answer') : t('console.question.answers')}
      </div>
      <div class="rows">
        {#each questions as question, index (index)}
          {@const open = shown === index || isFound(question)}
          <div class="row">
            <button
              type="button"
              aria-expanded={open}
              onclick={() => (shown = shown === index ? null : index)}
            >
              <span class="topic">{question.header}</span>
              <span class="answer">
                {answers === null
                  ? t('console.request.dropped')
                  : answerText(question, answers[index] ?? '')}
              </span>
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                <path d="M3 5l4 4 4-4" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </button>
            {#if open}
              <div class="more"><QuestionDetails {question} answer={answers?.[index]} {t} /></div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .questions {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-12);
    width: 100%;
    max-width: var(--conversation-width);
    container-type: inline-size;
  }

  /* Open, but the user reads the conversation. */
  .waiting {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    padding: var(--space-10) var(--space-12) var(--space-10) var(--space-16);
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border-left: 3px solid var(--color-brand-primary);
    border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
  }

  .waiting :global(.back) {
    margin-left: auto;
  }

  .lamp {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--color-brand-primary);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
  }

  .plain {
    padding: var(--space-12) var(--space-16);
    background: var(--color-surface-panel);
    border-radius: var(--radius-lg);
  }

  .small-stage {
    display: grid;
    grid-template-columns: 128px 1fr;
    overflow: hidden;
    background: var(--color-surface-panel);
    border-radius: var(--radius-lg);
  }

  .sheet {
    padding: var(--space-12) var(--space-32) var(--space-12) var(--space-16);
    font-size: var(--font-size-lg);
    font-style: italic;
    font-weight: var(--font-weight-display);
    line-height: 20px;
    color: var(--color-surface-ink);
    background: linear-gradient(
      160deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 70%,
      var(--color-brand-highlight)
    );
    clip-path: polygon(0 0, 100% 0, calc(100% - 20px) 100%, 0 100%);
  }

  .count {
    display: block;
    font-size: var(--font-size-2xl);
    line-height: 26px;
  }

  .dropped .sheet {
    color: var(--color-text-muted);
    background: var(--color-surface-hover);
  }

  .rows {
    align-self: center;
    min-width: 0;
    padding: var(--space-6) var(--space-16) var(--space-6) var(--space-8);
  }

  .row + .row {
    border-top: 1px solid var(--color-surface-line);
  }

  button {
    display: grid;
    grid-template-columns: 104px 1fr 12px;
    gap: var(--space-12);
    align-items: baseline;
    width: 100%;
    padding: var(--space-8) 0;
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    border: 0;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .topic {
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .answer {
    min-width: 0;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    transition: color var(--motion-fast) var(--ease);
  }

  .dropped .answer {
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  button:hover .answer {
    color: var(--color-brand-highlight);
  }

  button svg {
    align-self: center;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  button[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }

  .more {
    padding: var(--space-2) 0 var(--space-12) 116px;
  }

  @container (max-width: 560px) {
    .small-stage {
      grid-template-columns: 104px 1fr;
    }

    .sheet {
      padding-right: var(--space-24);
      padding-left: var(--space-12);
      font-size: var(--font-size-md);
    }

    button {
      grid-template-columns: 1fr 12px;
      gap: 0 var(--space-12);
    }

    .topic {
      grid-column: 1 / -1;
    }

    .more {
      padding-left: 0;
    }
  }
</style>
