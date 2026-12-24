<script lang="ts">
  // Claude's open questions, one at a time over the whole conversation (spec 0047, FB1 to FB11):
  // the question on a slanted sheet of Tower's colours, beside it the answers in full.
  import { onDestroy, untrack } from 'svelte';
  import Button from './Button.svelte';
  import FilterRail from './FilterRail.svelte';
  import TextField from './TextField.svelte';
  import type { Translate } from './i18n';
  import { MOTION_MEDIUM, motionDuration } from './motion';
  import type { QuestionDraft } from './questionDraft.svelte';
  import { isRecommended, optionName } from './questionText';

  let {
    draft,
    t,
    active = true,
    onAnswer,
    onRead,
  }: {
    draft: QuestionDraft;
    t: Translate;
    /** The stage can be reached: no other view of the session is shown. */
    active?: boolean;
    /** Every question has its answer. */
    onAnswer: () => void;
    /** The user wants to read the conversation first. */
    onRead: () => void;
  } = $props();

  /** From this length on a question is set smaller. */
  const LONG_QUESTION = 300;
  /** The user has to pause typing this long before a key picks something. */
  const QUIET_MILLISECONDS = 600;

  let stage = $state<HTMLElement>();
  let answers = $state<HTMLDivElement>();
  let field = $state<HTMLInputElement>();

  /** The option the user stands on, or `null` while they write. */
  let hot = $state<number | null>(0);
  /** The options whose preview is open. One that is open stays so: nothing jumps away. */
  let opened = $state<number[]>([0]);
  /** Not all answers are in sight. */
  let more = $state(false);

  const index = $derived(draft.current);
  const question = $derived(draft.questions[index]);
  const several = $derived(question?.multiSelect ?? false);

  // Another question starts at its first option, and the keys go to the stage. Who is busy
  // elsewhere in the window keeps the keyboard.
  $effect(() => {
    void draft.current;
    const reachable = active;
    untrack(() => {
      hot = 0;
      opened = [0];
      if (!reachable || !stage) return;

      const focused = document.activeElement;
      const free = focused === null || focused === document.body;
      if (free || stage.parentElement?.contains(focused)) stage.focus({ preventScroll: true });
    });
  });

  function measure() {
    if (!answers) return;
    more = answers.scrollHeight - answers.clientHeight - answers.scrollTop > 4;
  }

  $effect(() => {
    if (!answers) return;

    const sizes = new ResizeObserver(measure);
    sizes.observe(answers);
    if (answers.firstElementChild) sizes.observe(answers.firstElementChild);
    return () => sizes.disconnect();
  });

  function standOn(option: number) {
    hot = option;
    if (!opened.includes(option)) opened = [...opened, option];
  }

  let goingOn: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(goingOn));

  /** To the next question without an answer, or with all of them to Claude. */
  function goOn() {
    clearTimeout(goingOn);
    if (!draft.answered(draft.current)) return;

    const next = draft.nextOpen;
    if (next === null) onAnswer();
    else draft.current = next;
  }

  function pick(option: number) {
    const label = question?.options[option]?.label;
    if (label === undefined) return;

    const at = draft.current;
    standOn(option);
    draft.pick(at, label);
    clearTimeout(goingOn);
    if (several) return;

    // The user sees what was picked before it goes on.
    goingOn = setTimeout(() => {
      if (draft.current === at) goOn();
    }, motionDuration(MOTION_MEDIUM));
  }

  // The stage may come while the user writes a message: those keys must not answer anything.
  let armed = false;
  let lastKey = performance.now();

  function isMeant(): boolean {
    const now = performance.now();
    armed ||= now - lastKey >= QUIET_MILLISECONDS;
    lastKey = now;
    return armed;
  }

  function step(by: number) {
    const count = question?.options.length ?? 0;
    if (count === 0) return;

    const from = hot ?? (by > 0 ? -1 : count);
    standOn((from + by + count) % count);
    stage?.focus({ preventScroll: true });
    if (hot !== null) {
      answers?.querySelectorAll('.option')[hot]?.scrollIntoView({ block: 'nearest' });
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      onRead();
      return;
    }

    const writes = event.target === field;
    const meant = isMeant();
    if (event.key === 'Tab') return;
    if (!writes && !meant) {
      event.preventDefault();
      return;
    }

    const vertical = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const sideways = writes ? undefined : { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const by = vertical ?? sideways;
    if (by !== undefined) {
      event.preventDefault();
      step(by);
      return;
    }

    if (writes) {
      if (event.key !== 'Enter' || event.repeat) return;
      event.preventDefault();
      goOn();
      return;
    }

    // The buttons beside the options answer Enter and the space bar themselves.
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest('button');
    const onOption = button?.classList.contains('answer') ?? false;
    if ((event.key === 'Enter' || event.key === ' ') && (!button || onOption)) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === 'Enter' && several) goOn();
      else if (hot !== null) pick(hot);
      return;
    }

    if (/^[1-9]$/.test(event.key) && !event.repeat) pick(Number(event.key) - 1);
  }
</script>

{#if question}
  <!-- The keys belong to the stage as a whole, as those of a menu. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section
    class="stage"
    tabindex="-1"
    aria-label={question.question}
    bind:this={stage}
    onkeydown={onKeydown}
    onpointerdown={() => (armed = true)}
  >
    <div class="halves">
      <div class="sheet">
        {#key index}
          <div class="asked">
            {#if question.header !== ''}<p class="topic">{question.header}</p>{/if}
            <h2 class:long={question.question.length > LONG_QUESTION}>{question.question}</h2>
          </div>
        {/key}
      </div>

      <div class="side">
        <div class="head">
          {#if draft.questions.length > 1}
            <FilterRail class="topics">
              {#each draft.questions as asked, at (at)}
                <Button
                  filter
                  size="sm"
                  pressed={at === index}
                  tone={at !== index && draft.answered(at) ? 'success' : undefined}
                  onclick={() => (draft.current = at)}
                >
                  {asked.header || at + 1}
                </Button>
              {/each}
            </FilterRail>
          {/if}
          <Button class="read" variant="quiet" size="sm" onclick={onRead}>
            {t('console.question.read')}
          </Button>
        </div>

        <div class="answers" class:more bind:this={answers} onscroll={measure}>
          {#key index}
            <div class="list">
              {#each question.options as option, at (option.label)}
                {@const picked = draft.has(index, option.label)}
                <!-- The pointer only says where the user stands; the button inside is what picks. -->
                <div
                  class="option"
                  class:hot={at === hot}
                  class:picked
                  role="presentation"
                  onpointerenter={() => standOn(at)}
                >
                  <button
                    class="answer"
                    type="button"
                    role={several ? 'checkbox' : undefined}
                    aria-checked={several ? picked : undefined}
                    aria-pressed={several ? undefined : picked}
                    onfocus={() => standOn(at)}
                    onclick={() => pick(at)}
                  >
                    <span class="number" aria-hidden="true">
                      {#if picked}
                        <svg width="14" height="14" viewBox="0 0 12 12" fill="none">
                          <path
                            d="M2 6.5l2.8 2.8L10 3.5"
                            stroke="currentColor"
                            stroke-width="2.2"
                          />
                        </svg>
                      {:else}{at + 1}{/if}
                    </span>
                    <span class="what">
                      <span class="name">{optionName(option.label)}</span>
                      {#if isRecommended(option.label)}
                        <span class="recommended">{t('console.question.recommended')}</span>
                      {/if}
                      <span class="description">{option.description}</span>
                    </span>
                  </button>
                  {#if option.preview && opened.includes(at)}
                    <pre class="preview">{option.preview}</pre>
                  {/if}
                </div>
              {/each}
              <div class="own">
                <TextField
                  bare
                  size="lg"
                  placeholder={t('console.question.other')}
                  aria-label={`${question.question} ${t('console.question.other')}`}
                  bind:element={field}
                  value={draft.own(index)}
                  oninput={(event) => draft.write(index, event.currentTarget.value)}
                  onfocus={() => (hot = null)}
                />
              </div>
            </div>
          {/key}
        </div>

        <div class="foot">
          <span class="hint">
            {several ? t('console.question.hint_several') : t('console.question.hint_one')}
          </span>
          <Button
            class="on"
            variant="primary"
            size="lg"
            disabled={!draft.answered(index)}
            onclick={goOn}
          >
            {draft.last ? t('console.question.submit') : t('console.question.next')}
          </Button>
        </div>
      </div>
    </div>
  </section>
{/if}

<style>
  .stage {
    position: absolute;
    inset: 0;
    z-index: 5;
    background: var(--color-surface-ink);
    outline: none;
    /* How the halves stand follows from the room of the view, not from that of the window. */
    container-type: size;
  }

  .halves {
    display: flex;
    height: 100%;
  }

  .sheet {
    display: flex;
    flex: none;
    width: 356px;
    color: var(--color-surface-ink);
    background: linear-gradient(
      160deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 70%,
      var(--color-brand-highlight)
    );
    clip-path: polygon(0 0, 100% 0, calc(100% - 64px) 100%, 0 100%);
    animation: wipe var(--motion-medium) var(--ease) both;
  }

  @keyframes wipe {
    from {
      transform: translateX(-100%);
    }
  }

  .asked {
    max-height: 100%;
    margin: auto 0;
    padding: var(--space-24) 72px var(--space-24) var(--space-32);
    overflow-y: auto;
    user-select: text;
    animation: rise var(--motion-medium) var(--ease) both;
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  .topic {
    margin: 0 0 var(--space-12);
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  h2 {
    margin: 0;
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-strong);
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  h2.long {
    font-size: var(--font-size-md);
    line-height: 1.55;
  }

  .side {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    padding: var(--space-16) var(--space-32) var(--space-12) var(--space-16);
  }

  .head {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 28px;
  }

  .head :global(.topics) {
    flex: 0 1 auto;
    flex-wrap: wrap;
    min-width: 0;
  }

  .head :global(.read) {
    margin-left: auto;
  }

  .answers {
    display: flex;
    flex: 1;
    min-height: 0;
    padding: var(--space-8) 0;
    overflow-y: auto;
    scrollbar-color: var(--color-surface-line-strong) transparent;
    scrollbar-width: thin;
  }

  .answers.more {
    mask-image: linear-gradient(var(--color-surface-ink) calc(100% - 48px), transparent);
  }

  .list {
    width: 100%;
    margin: auto 0;
    animation: rise var(--motion-medium) var(--ease) both;
  }

  .option {
    position: relative;
    isolation: isolate;
  }

  /* Where the user stands: a ground that slides in, with an edge in pink. */
  .option::before {
    position: absolute;
    inset: 0;
    z-index: -1;
    content: '';
    background: var(--color-surface-raised);
    border-left: 3px solid var(--color-brand-primary);
    border-radius: var(--radius-md);
    opacity: 0;
    transform: translateX(-12px);
    transition:
      opacity var(--motion-fast) var(--ease),
      transform var(--motion-fast) var(--ease);
  }

  .option.hot::before {
    opacity: 1;
    transform: none;
  }

  .answer {
    display: grid;
    grid-template-columns: 20px 1fr;
    gap: var(--space-10);
    width: 100%;
    padding: var(--space-8) var(--space-16);
    font: inherit;
    color: var(--color-text-muted);
    text-align: left;
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .number {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    line-height: 22px;
    color: var(--color-text-faint);
  }

  .number svg {
    vertical-align: middle;
  }

  .what {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .name {
    font-size: var(--font-size-xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    line-height: 1.25;
    color: var(--color-text-normal);
  }

  .recommended {
    margin-left: var(--space-10);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-feedback-success);
  }

  .description {
    display: block;
    margin-top: var(--space-2);
    line-height: 1.5;
    white-space: pre-line;
  }

  .hot .name {
    color: var(--color-text-strong);
  }

  .hot .description {
    color: var(--color-text-normal);
  }

  .picked .name,
  .picked .number {
    color: var(--color-brand-primary);
  }

  .preview {
    max-height: 320px;
    margin: 0 var(--space-16) 0 46px;
    padding: var(--space-8) var(--space-12) var(--space-12);
    overflow: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    line-height: 1.5;
    color: var(--color-text-normal);
    user-select: text;
  }

  /* The line to write on is the frame of the field. */
  .own {
    margin: var(--space-8) var(--space-16) var(--space-4) 46px;
    border-bottom: 1px solid var(--color-surface-line-strong);
    transition: border-color var(--motion-fast) var(--ease);
  }

  .own:focus-within {
    border-color: var(--color-brand-primary);
  }

  .own :global(.field) {
    width: 100%;
  }

  .foot {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    padding-top: var(--space-8);
  }

  .hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .foot :global(.on) {
    margin-left: auto;
  }

  @container (min-width: 1200px) {
    .sheet {
      width: 460px;
    }

    h2.long {
      font-size: var(--font-size-lg);
    }

    .side {
      padding-right: 64px;
      padding-left: var(--space-32);
    }

    .list {
      max-width: 900px;
    }

    .description {
      font-size: var(--font-size-lg);
    }
  }

  /* Little room: the question stands above the answers, and both scroll together. */
  @container (max-width: 760px) {
    .halves {
      flex-direction: column;
      overflow-y: auto;
      scrollbar-color: var(--color-surface-line-strong) transparent;
      scrollbar-width: thin;
    }

    .sheet {
      width: auto;
      clip-path: polygon(0 0, 100% 0, 100% calc(100% - 28px), 0 100%);
    }

    .asked {
      max-height: none;
      margin: 0;
      padding: var(--space-16) var(--space-24) 40px;
    }

    .topic {
      margin-bottom: var(--space-4);
      font-size: var(--font-size-xl);
    }

    h2 {
      font-size: var(--font-size-lg);
    }

    .side {
      flex: 1 0 auto;
      padding: var(--space-4) var(--space-24) 0;
    }

    .answers {
      flex: 1 0 auto;
      overflow: visible;
    }

    .answers.more {
      mask-image: none;
    }

    .list {
      margin: 0;
    }

    .foot {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: 0 -24px;
      padding: var(--space-8) var(--space-24);
      background: var(--color-surface-ink);
      border-top: 1px solid var(--color-surface-line);
    }
  }
</style>
