<script lang="ts">
  // Questions Claude asks the user (spec 0001, R5 to R8). A question with one answer has
  // buttons, one with several has checkboxes; each also takes the user's own words. Which
  // options are picked is display state until the user answers.
  import type { Answer, Question } from './bridge';
  import type { Translate } from './i18n';

  let {
    questions,
    answer,
    t,
    onAnswer,
  }: {
    questions: Question[];
    answer: Answer;
    t: Translate;
    onAnswer: (picked: string[][]) => void;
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
  class="questions {answer.kind}"
  onsubmit={(event) => {
    event.preventDefault();
    if (complete) onAnswer(result);
  }}
>
  {#each questions as question, index (index)}
    <fieldset disabled={answer.kind !== 'open'}>
      <legend>
        {#if question.header !== ''}<span class="header">{question.header}</span>{/if}
        {question.question}
      </legend>

      {#if answer.kind === 'given'}
        <p class="given">{answer.answers[index]}</p>
      {:else if answer.kind === 'dropped'}
        <p class="dropped">{t('console.request.dropped')}</p>
      {:else}
        <div class="options">
          {#each question.options as option (option.label)}
            {#if question.multiSelect}
              <label class="option">
                <input
                  type="checkbox"
                  checked={(picked[index] ?? []).includes(option.label)}
                  onchange={() => toggle(index, option.label)}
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
        <input
          class="own"
          type="text"
          placeholder={t('console.question.other')}
          aria-label={`${question.question} ${t('console.question.other')}`}
          bind:value={own[index]}
        />
      {/if}
    </fieldset>
  {/each}

  {#if answer.kind === 'open'}
    <button class="submit" type="submit" disabled={!complete}>
      {t('console.question.submit')}
    </button>
  {/if}
</form>

<style>
  .questions {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: var(--conversation-width);
    padding: 10px 14px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: 6px;
  }

  /* Open questions are as loud as an open permission: Claude waits for them. */
  .questions.open {
    gap: 18px;
    margin-top: 6px;
    padding: 20px;
    border: 0;
    border-radius: 12px;
    box-shadow:
      0 0 0 1.5px var(--color-brand-primary),
      0 0 18px color-mix(in srgb, var(--color-brand-primary) 60%, transparent),
      inset 0 0 16px color-mix(in srgb, var(--color-brand-primary) 20%, transparent);
    animation: arrive 300ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  .open legend {
    font-size: 18px;
    font-style: italic;
    font-weight: 800;
    text-shadow: 0 0 14px color-mix(in srgb, var(--color-brand-primary) 90%, transparent);
  }

  .open .header {
    font-style: normal;
    text-shadow: none;
    vertical-align: middle;
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 8px;
    padding: 0;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .header {
    margin-right: 8px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 400;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .option {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 8px 12px;
    font: inherit;
    text-align: left;
    color: var(--color-text-normal);
    background: var(--color-surface-ink);
    border: 1.5px solid color-mix(in srgb, var(--color-brand-secondary) 55%, transparent);
    border-radius: 8px;
    cursor: pointer;
    transition:
      border-color 150ms,
      box-shadow 150ms;
  }

  .option:hover,
  .option.picked,
  .option:has(input:checked) {
    border-color: var(--color-brand-secondary);
    box-shadow: 0 0 12px color-mix(in srgb, var(--color-brand-secondary) 45%, transparent);
  }

  .label {
    flex: none;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .description {
    font-size: 13px;
    color: var(--color-text-muted);
  }

  input[type='checkbox'] {
    flex: none;
    align-self: center;
    accent-color: var(--color-feedback-info);
  }

  .own {
    padding: 8px 12px;
    font: inherit;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  .own::placeholder {
    color: var(--color-text-faint);
  }

  .given,
  .dropped {
    margin: 0;
    color: var(--color-text-normal);
  }

  .dropped {
    font-size: 12px;
    color: var(--color-text-faint);
  }

  .submit {
    align-self: flex-start;
    min-height: 44px;
    padding: 0 26px;
    font-size: 15px;
    font-weight: 700;
    color: var(--color-surface-ink);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border: 0;
    border-radius: 8px;
    box-shadow: 0 0 20px color-mix(in srgb, var(--color-brand-primary) 70%, transparent);
    cursor: pointer;
  }

  .submit:disabled {
    cursor: not-allowed;
    opacity: 0.4;
    box-shadow: none;
  }

  /* A checkbox takes the focus for its whole option. */
  .option:has(input:focus-visible) {
    outline: 2px solid var(--color-signal-working);
    outline-offset: 2px;
  }
</style>
