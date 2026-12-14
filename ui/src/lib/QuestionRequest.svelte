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

  /* A question can run to several sentences: it reads as calm text, the frame is what's loud. */
  .open legend {
    font-size: 15.5px;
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
    color: var(--color-text-normal);
  }

  .text {
    display: block;
    max-width: 72ch;
    line-height: 1.6;
  }

  .header {
    display: inline-block;
    margin-bottom: 8px;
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

  /* Drawn by Tower, not by the system: the system's empty box is dark on the dark ground in
     some web views and then cannot be told from no box at all. */
  input[type='checkbox'] {
    flex: none;
    align-self: center;
    display: grid;
    place-content: center;
    width: 18px;
    height: 18px;
    margin: 0;
    appearance: none;
    background: var(--color-surface-ink);
    border: 1.5px solid var(--color-text-muted);
    border-radius: 4px;
    cursor: pointer;
  }

  .option:hover input[type='checkbox'] {
    border-color: var(--color-text-strong);
  }

  input[type='checkbox']:checked {
    background: var(--color-feedback-info);
    border-color: var(--color-feedback-info);
  }

  /* The tick: two sides of a small box, turned. */
  input[type='checkbox']:checked::after {
    width: 5px;
    height: 9px;
    margin-top: -2px;
    content: '';
    border: solid var(--color-surface-ink);
    border-width: 0 2px 2px 0;
    rotate: 45deg;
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

  /* What the user answered stands out from the question: it is what was decided. */
  p.given {
    display: flex;
    gap: 8px;
    align-items: baseline;
    width: fit-content;
    max-width: 100%;
    padding: 6px 12px 6px 10px;
    font-weight: 600;
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 22%, transparent);
    border-left: 3px solid var(--color-brand-secondary);
    border-radius: 0 6px 6px 0;
  }

  p.given svg {
    flex: none;
    color: var(--color-brand-secondary-end);
    translate: 0 1px;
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
