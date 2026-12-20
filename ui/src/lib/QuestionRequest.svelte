<script lang="ts">
  // Questions Claude asks the user (spec 0001, R5 to R8). A question with one answer has
  // buttons, one with several has checkboxes; each also takes the user's own words. Which
  // options are picked is display state until the user answers.
  import Checkbox from './Checkbox.svelte';
  import type { Answer, Question } from './bridge';
  import type { Translate } from './i18n';

  let {
    questions,
    answer,
    t,
    onAnswer = () => {},
    readonly = false,
  }: {
    questions: Question[];
    answer: Answer;
    t: Translate;
    onAnswer?: (picked: string[][]) => void;
    /** Shown only, as in the commands of a session: nothing can be picked or sent. */
    readonly?: boolean;
  } = $props();

  let picked = $state<string[][]>([]);
  let own = $state<string[]>([]);

  // What goes to Claude per question: the picked options, then the user's own words.
  const result = $derived(
    questions.map((question, index) => {
      const words = (own[index] ?? '').trim();
      const labels = picked[index] ?? [];
      if (words === '') return labels;
      return question.multiSelect ? [...labels, words] : [words];
    }),
  );
  const complete = $derived(result.every((labels) => labels.length > 0));

  function pick(index: number, label: string) {
    picked[index] = [label];
    own[index] = '';

    // A single question with one answer needs no second click.
    if (questions.length === 1) onAnswer([[label]]);
  }

  function toggle(index: number, label: string) {
    const labels = picked[index] ?? [];
    picked[index] = labels.includes(label)
      ? labels.filter((known) => known !== label)
      : [...labels, label];
  }
</script>

<form
  class="questions {readonly && answer.kind === 'open' ? 'shown' : answer.kind}"
  onsubmit={(event) => {
    event.preventDefault();
    if (complete) onAnswer(result);
  }}
>
  {#each questions as question, index (index)}
    <fieldset disabled={readonly || answer.kind !== 'open'}>
      <legend>
        {#if question.header !== ''}<span class="header">{question.header}</span>{/if}
        <span class="text">{question.question}</span>
      </legend>

      {#if answer.kind === 'given'}
        <p class="given">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 6.5l2.8 2.8L10 3.5" stroke="currentColor" stroke-width="1.8" />
          </svg>
          <span>{answer.answers[index]}</span>
        </p>
      {:else if answer.kind === 'dropped'}
        <p class="dropped">{t('console.request.dropped')}</p>
      {:else}
        <div class="options">
          {#each question.options as option (option.label)}
            {#if question.multiSelect}
              <label class="option">
                <Checkbox
                  checked={(picked[index] ?? []).includes(option.label)}
                  onChange={() => toggle(index, option.label)}
                />
                <span class="label">{option.label}</span>
                <span class="description">{option.description}</span>
              </label>
            {:else}
              <button
                class="option"
                class:picked={(picked[index] ?? []).includes(option.label) &&
                  (own[index] ?? '').trim() === ''}
                type="button"
                aria-pressed={(picked[index] ?? []).includes(option.label)}
                onclick={() => pick(index, option.label)}
              >
                <span class="label">{option.label}</span>
                <span class="description">{option.description}</span>
              </button>
            {/if}
          {/each}
        </div>
        {#if !readonly}
          <input
            class="own"
            type="text"
            placeholder={t('console.question.other')}
            aria-label={`${question.question} ${t('console.question.other')}`}
            bind:value={own[index]}
          />
        {/if}
      {/if}
    </fieldset>
  {/each}

  {#if answer.kind === 'open' && !readonly}
    <button class="submit" type="submit" disabled={!complete}>
      {t('console.question.submit')}
    </button>
  {/if}
</form>

<style>
  .questions {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    max-width: var(--conversation-width);
    padding: var(--space-10) var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  /* Open questions are as loud as an open permission: Claude waits for them. */
  .questions.open {
    gap: var(--space-16);
    margin-top: var(--space-6);
    padding: var(--space-20);
    border: 0;
    border-radius: var(--radius-lg);
    box-shadow:
      var(--ring) var(--color-brand-primary),
      var(--glow-lg) color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
    animation: arrive var(--motion-medium) var(--ease) both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  /* A question can run to several sentences: it reads as calm text, the frame is what's loud. */
  .open legend {
    font-size: var(--font-size-lg);
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--space-8);
    padding: 0;
    color: var(--color-text-normal);
  }

  .text {
    display: block;
    max-width: 72ch;
    line-height: 1.6;
  }

  .header {
    display: inline-block;
    margin-bottom: var(--space-8);
    padding: var(--space-2) var(--space-8);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .option {
    display: flex;
    align-items: baseline;
    gap: var(--space-10);
    padding: var(--space-8) var(--space-12);
    font: inherit;
    text-align: left;
    color: var(--color-text-normal);
    background: var(--color-surface-ink);
    border: 1.5px solid
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
    border-radius: var(--radius-lg);
    cursor: pointer;
    transition:
      border-color var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  .option:hover,
  .option.picked,
  .option:has(input:checked) {
    border-color: var(--color-brand-secondary);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }

  .label {
    flex: none;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .description {
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  .option > :global(.checkbox) {
    align-self: center;
  }

  .own {
    padding: var(--space-8) var(--space-12);
    font: inherit;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .own::placeholder {
    color: var(--color-text-faint);
  }

  .given,
  .dropped {
    margin: 0;
    color: var(--color-text-normal);
  }

  /* What the user answered stands out from the question: it is what was decided. */
  p.given {
    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    width: fit-content;
    max-width: 100%;
    padding: var(--space-6) var(--space-12) var(--space-6) var(--space-10);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-left: 3px solid var(--color-brand-secondary);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  p.given svg {
    flex: none;
    color: var(--color-brand-secondary-end);
    translate: 0 1px;
  }

  .dropped {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .submit {
    align-self: flex-start;
    min-height: 44px;
    padding: 0 var(--space-24);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border: 0;
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
    cursor: pointer;
  }

  .submit:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
    box-shadow: none;
  }

  /* A checkbox takes the focus for its whole option. */
  .option:has(input:focus-visible) {
    outline: 2px solid var(--color-signal-working);
    outline-offset: 2px;
  }
</style>
