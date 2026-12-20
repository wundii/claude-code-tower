<script lang="ts">
  // A small button that opens the search in what the user wrote to the session before. The
  // popup lies above the nearest positioned element around the button, which is the composer.
  // The search field is at its bottom, next to the composer; above it the inputs, the newest
  // lowest. A chosen input goes to `onPick`; Escape or a click next to the popup close it
  // unchanged.
  import { cubicOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { Locale } from './bridge';
  import type { Translate } from './i18n';
  import { ago, searchHistory } from './inputHistory';
  import type { HistoryEntry } from './inputHistory';
  import { MOTION_MEDIUM, motionDuration } from './motion';

  let {
    history,
    t,
    locale,
    nowSeconds = () => Date.now() / 1000,
    onPick,
    onClose,
  }: {
    /** The earlier inputs, the newest first. */
    history: HistoryEntry[];
    t: Translate;
    locale: Locale;
    /** The time, in seconds since 1970 (UTC). Tests give a fixed one. */
    nowSeconds?: () => number;
    onPick: (text: string) => void;
    /** The popup was closed without a choice. */
    onClose: () => void;
  } = $props();

  const id = $props.id();
  const listId = `${id}-list`;

  let open = $state(false);
  let query = $state('');
  // The place of the selected input in `matches`, where the newest is the first.
  let selectedIndex = $state(0);
  // The time the popup was opened at. The ages of the inputs are told from then.
  let openedAtSeconds = $state(0);
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLDivElement>();

  const matches = $derived(searchHistory(history, query));
  // The list shows the oldest input at its top and the newest at its bottom.
  const shown = $derived(matches.map((match, index) => ({ match, index })).reverse());

  /** Opens the search, empty and with the newest input selected. */
  export function show() {
    query = '';
    selectedIndex = 0;
    openedAtSeconds = nowSeconds();
    open = true;
  }

  /** Closes the search without telling anyone. */
  export function hide() {
    open = false;
  }

  // The keyboard starts in the search field.
  $effect(() => {
    if (open) field?.focus();
  });

  // The selected input stays in view while the keyboard moves through a long list. At first
  // that is the newest, so the list starts at its bottom.
  $effect(() => {
    void selectedIndex;
    void shown;
    list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  });

  function optionId(index: number): string {
    return `${id}-option-${index}`;
  }

  function close() {
    open = false;
    onClose();
  }

  function pick(text: string) {
    open = false;
    onPick(text);
  }

  function select(index: number) {
    const last = matches.length - 1;
    selectedIndex = Math.max(0, Math.min(index, last));
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // Up on the screen are the older inputs.
      select(selectedIndex + (event.key === 'ArrowUp' ? 1 : -1));
      return;
    }

    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      const match = matches[selectedIndex];
      if (match !== undefined) pick(match.text);
    }
  }

  /** Fades the popup in or out while it moves a few pixels up from below. */
  function rise(_node: Element, { duration }: { duration: number }): TransitionConfig {
    return {
      duration: motionDuration(duration),
      easing: cubicOut,
      css: (progress) =>
        `opacity: ${progress}; transform: translateY(${(1 - progress) * 8}px) scale(${0.97 + progress * 0.03})`,
    };
  }
</script>

<button
  class="trigger"
  class:open
  type="button"
  title={t('console.history.open')}
  aria-label={t('console.history.open')}
  aria-haspopup="dialog"
  aria-expanded={open}
  onclick={() => (open ? close() : show())}
>
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M3 8a5 5 0 1 0 1.6-3.7" stroke="currentColor" stroke-width="1.4" />
    <path d="M2.6 2.2v2.6h2.6" stroke="currentColor" stroke-width="1.4" />
    <path d="M8 5.2V8l1.9 1.3" stroke="currentColor" stroke-width="1.4" />
  </svg>
</button>

{#if open}
  <div class="backdrop" role="presentation" onclick={close}></div>
  <div
    class="popup"
    role="dialog"
    tabindex="-1"
    aria-label={t('console.history.title')}
    onkeydown={onKeydown}
    transition:rise={{ duration: MOTION_MEDIUM }}
  >
    <div class="title" aria-hidden="true">{t('console.history.title')}</div>
    {#if matches.length === 0}
      <p class="empty" role="status">{t('console.history.empty')}</p>
    {:else}
      <div
        class="entries"
        id={listId}
        role="listbox"
        aria-label={t('console.history.title')}
        bind:this={list}
      >
        {#each shown as { match, index } (match.text)}
          <button
            type="button"
            role="option"
            tabindex="-1"
            id={optionId(index)}
            class:selected={index === selectedIndex}
            aria-selected={index === selectedIndex}
            onclick={() => pick(match.text)}
          >
            <!-- prettier-ignore -->
            <span class="text">{#each match.parts as part, partIndex (partIndex)}{#if part.matched}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span>
            {#if match.sentSeconds !== null}
              <time datetime={new Date(match.sentSeconds * 1000).toISOString()}>
                {ago(match.sentSeconds, openedAtSeconds, locale)}
              </time>
            {/if}
          </button>
        {/each}
      </div>
    {/if}

    <input
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      placeholder={t('console.history.search')}
      aria-label={t('console.history.search')}
      aria-expanded="true"
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={matches.length > 0 ? optionId(selectedIndex) : undefined}
      bind:this={field}
      bind:value={query}
      oninput={() => (selectedIndex = 0)}
    />
  </div>
{/if}

<style>
  button {
    color: var(--color-text-normal);
    background: none;
    cursor: pointer;
  }

  .trigger {
    position: relative;
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition:
      color var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  .trigger:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .trigger.open {
    /* Above the backdrop, so a click on it closes the popup itself. */
    z-index: 3;
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
    border-color: var(--color-brand-primary);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .popup {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 8px);
    left: 28px;
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    max-width: 720px;
    padding: var(--space-12);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu),
      var(--glow-lg)
        color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
    transform-origin: bottom center;
  }

  .title {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }

  input {
    min-height: 34px;
    padding: 0 var(--space-10);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  input:focus-visible {
    outline: none;
    border-color: var(--color-brand-primary);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
  }

  .empty {
    margin: 0;
    padding: var(--space-4) var(--space-4) var(--space-10);
    color: var(--color-text-muted);
  }

  .entries {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-height: 300px;
    overflow-y: auto;
  }

  .entries button {
    flex: none;
    padding: var(--space-8) var(--space-10);
    text-align: left;
    border: 0;
    border-left: 2px solid transparent;
    border-radius: var(--radius-md);
    transition: background-color var(--motion-fast) var(--ease);
  }

  .entries button:hover {
    background: var(--color-surface-hover);
  }

  .entries button.selected {
    color: var(--color-text-strong);
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      color-mix(in srgb, var(--color-brand-primary-end) var(--tint-hover), transparent)
    );
    border-left-color: var(--color-brand-primary);
  }

  /* A long input shows its first lines only. */
  .text {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  time {
    display: block;
    margin-top: var(--space-2);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  mark {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
    border-radius: var(--radius-xs);
  }
</style>
