<script lang="ts">
  // A text field for a merge request that knows emoji: typing a colon and two letters
  // (`:ta`) shows the emoji that fit below the field, arrows walk through them, Enter or Tab
  // takes one, Escape closes them. The button in the corner opens all of them with a search.
  // What goes in is the emoji itself, which GitLab and GitHub show as it is.
  import { tick } from 'svelte';
  import { findEmoji, typedShortName, type Emoji } from './emoji';
  import type { Translate } from './i18n';
  import { pop } from './motion';

  let {
    value = $bindable(''),
    field = $bindable(),
    label,
    placeholder = '',
    rows = 3,
    onkeydown,
    t,
  }: {
    value?: string;
    field?: HTMLTextAreaElement;
    label: string;
    placeholder?: string;
    rows?: number;
    /** Keys the field does not use itself, like Ctrl+Enter or Escape for the box around it. */
    onkeydown?: (event: KeyboardEvent) => void;
    t: Translate;
  } = $props();

  /** The short name being typed and the emoji that fit it. */
  let typed = $state<{ start: number; found: Emoji[] } | null>(null);
  let active = $state(0);
  let picking = $state(false);
  let search = $state('');
  let searchField = $state<HTMLInputElement>();
  const found = $derived(findEmoji(search));

  /** The popups open above the field where there is more room there than below it. */
  let upward = $state(false);

  function lookForRoom() {
    const box = field?.getBoundingClientRect();
    upward = box !== undefined && box.top > window.innerHeight - box.bottom;
  }

  /** Where the emoji of the picker goes: the caret when the picker was opened. */
  let at = { start: 0, end: 0 };

  function lookAtCaret() {
    if (!field) return;
    const short = typedShortName(value, field.selectionStart);
    const fitting = short === null ? [] : findEmoji(short.query, 8);
    typed = short === null || fitting.length === 0 ? null : { start: short.start, found: fitting };
    if (typed) lookForRoom();
    active = 0;
  }

  async function put(char: string, start: number, end: number) {
    value = value.slice(0, start) + char + value.slice(end);
    typed = null;
    await tick();
    field?.focus();
    field?.setSelectionRange(start + char.length, start + char.length);
  }

  function take(emoji: Emoji) {
    if (!typed || !field) return;
    void put(emoji.char, typed.start, field.selectionStart);
  }

  function onFieldKeydown(event: KeyboardEvent) {
    if (typed) {
      const count = typed.found.length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        active = (active + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
        return;
      }
      if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') {
        event.preventDefault();
        const emoji = typed.found[active];
        if (emoji) take(emoji);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        typed = null;
        return;
      }
    }
    onkeydown?.(event);
  }

  async function openPicker() {
    at = { start: field?.selectionStart ?? value.length, end: field?.selectionEnd ?? value.length };
    typed = null;
    search = '';
    lookForRoom();
    picking = true;
    await tick();
    searchField?.focus();
  }

  function closePicker() {
    picking = false;
    field?.focus();
  }

  function pick(emoji: Emoji) {
    picking = false;
    void put(emoji.char, at.start, at.end);
  }

  function onPickerKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      // Meant for the picker, not for the box or dialog it stands in.
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    } else if (event.key === 'Enter' && event.target === searchField) {
      event.preventDefault();
      const first = found[0];
      if (first) pick(first);
    }
  }
</script>

<div class="field">
  <textarea
    bind:this={field}
    bind:value
    {rows}
    aria-label={label}
    {placeholder}
    oninput={lookAtCaret}
    onclick={lookAtCaret}
    onblur={() => (typed = null)}
    onkeydown={onFieldKeydown}></textarea>
  <button
    type="button"
    class="smiley"
    aria-label={t('emoji.pick')}
    title={t('emoji.pick')}
    aria-haspopup="dialog"
    aria-expanded={picking}
    onclick={() => void openPicker()}
  >
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3" />
      <circle cx="5.8" cy="6.6" r="0.9" fill="currentColor" />
      <circle cx="10.2" cy="6.6" r="0.9" fill="currentColor" />
      <path
        d="M5.2 9.6q2.8 2.6 5.6 0"
        fill="none"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
      />
    </svg>
  </button>

  {#if typed}
    <ul class="popup suggestions" class:upward role="listbox" aria-label={t('emoji.list')}>
      {#each typed.found as emoji, index (emoji.name)}
        <!-- The keys are handled by the text field, which keeps the focus. -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          role="option"
          aria-selected={index === active}
          class:active={index === active}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => take(emoji)}
        >
          <span class="char">{emoji.char}</span>
          <span class="name">:{emoji.name}:</span>
        </li>
      {/each}
    </ul>
  {/if}

  {#if picking}
    <div class="backdrop" role="presentation" onclick={closePicker}></div>
    <div
      class="popup picker"
      class:upward
      role="dialog"
      tabindex="-1"
      aria-label={t('emoji.pick')}
      onkeydown={onPickerKeydown}
      transition:pop={{ duration: 200 }}
    >
      <input
        bind:this={searchField}
        bind:value={search}
        class="search"
        type="search"
        placeholder={t('emoji.search')}
        aria-label={t('emoji.search')}
      />
      {#if found.length === 0}
        <p class="none">{t('emoji.none')}</p>
      {:else}
        <div class="grid">
          {#each found as emoji (emoji.name)}
            <button
              type="button"
              class="emoji"
              title=":{emoji.name}:"
              aria-label=":{emoji.name}:"
              onclick={() => pick(emoji)}
            >
              {emoji.char}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .field {
    position: relative;
  }

  textarea {
    box-sizing: border-box;
    display: block;
    width: 100%;
    min-height: 64px;
    padding: var(--space-8) var(--space-32) var(--space-8) var(--space-8);
    font: inherit;
    color: var(--color-text-strong);
    resize: vertical;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  textarea:focus {
    border-color: var(--color-brand-primary);
    outline: none;
  }

  .smiley {
    position: absolute;
    top: 5px;
    right: 5px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: none;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .smiley:hover,
  .smiley[aria-expanded='true'] {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  /* The same panel as the suggestions for a slash in the console. */
  .popup {
    position: absolute;
    top: calc(100% + 6px);
    z-index: 5;
    margin: 0;
    padding: var(--space-6);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent),
      0 12px 30px color-mix(in srgb, var(--color-surface-ink) var(--tint-strong), transparent),
      0 0 24px color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .popup.upward {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .suggestions {
    left: 0;
    width: min(100%, 320px);
    max-height: 264px;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-10);
    padding: var(--space-4) var(--space-10);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  li:hover {
    background: var(--color-surface-hover);
  }

  li.active {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .char {
    font-size: var(--font-size-xl);
  }

  .name {
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
  }

  .picker {
    top: 34px;
    right: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    width: 300px;
    transform-origin: top right;
  }

  .picker.upward {
    transform-origin: bottom right;
  }

  .search {
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-6) var(--space-8);
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .search:focus {
    border-color: var(--color-brand-primary);
    outline: none;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    max-height: 220px;
    overflow-y: auto;
  }

  .emoji {
    display: grid;
    place-items: center;
    height: 32px;
    padding: 0;
    font-size: var(--font-size-xl);
    background: none;
    border: none;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .emoji:hover,
  .emoji:focus-visible {
    background: var(--color-surface-hover);
    outline: none;
  }

  .none {
    margin: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }
</style>
