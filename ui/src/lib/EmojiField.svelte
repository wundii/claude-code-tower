<script lang="ts">
  // A text field for a merge request that knows emoji: typing a colon and two letters
  // (`:ta`) shows the emoji that fit below the field, arrows walk through them, Enter or Tab
  // takes one, Escape closes them. The button in the corner opens all of them with a search.
  // What goes in is the emoji itself, which GitLab and GitHub show as it is.
  import Button from './Button.svelte';
  import TextField from './TextField.svelte';
  import { tick } from 'svelte';
  import { findEmoji, typedShortName, type Emoji } from './emoji';
  import type { Translate } from './i18n';
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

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
  <Button
    class="smiley"
    variant="quiet"
    size="sm"
    icon
    label={t('emoji.pick')}
    aria-haspopup="dialog"
    aria-expanded={picking}
    data-opens={upward ? 'up' : undefined}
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
  </Button>

  {#if typed}
    <MenuPanel
      class={['suggestions', { upward }]}
      from={upward ? 'bottom' : 'top'}
      role="listbox"
      aria-label={t('emoji.list')}
    >
      {#each typed.found as emoji, index (emoji.name)}
        <!-- The keys are handled by the text field, which keeps the focus. -->
        <MenuItem
          role="option"
          tabindex={-1}
          aria-selected={index === active}
          active={index === active}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => take(emoji)}
        >
          {#snippet icon()}<span class="char">{emoji.char}</span>{/snippet}
          <span class="name">:{emoji.name}:</span>
        </MenuItem>
      {/each}
    </MenuPanel>
  {/if}

  {#if picking}
    <div class="backdrop" role="presentation" onclick={closePicker}></div>
    <MenuPanel
      class={['picker', { upward }]}
      from={upward ? 'bottom' : 'top'}
      align="end"
      role="dialog"
      tabindex={-1}
      aria-label={t('emoji.pick')}
      onkeydown={onPickerKeydown}
    >
      <TextField
        search
        class="search"
        clear={t('sidebar.filter.clear')}
        bind:element={searchField}
        bind:value={search}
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
    </MenuPanel>
  {/if}
</div>

<style>
  .field {
    position: relative;
  }

  /* The look of TextField, for several lines (design patterns, "Was kein Textfeld ist"). */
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
    outline: none;
    transition:
      border-color var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  textarea::placeholder {
    color: var(--color-text-faint);
  }

  textarea:hover {
    border-color: var(--color-text-faint);
  }

  textarea:focus {
    border-color: var(--color-brand-primary);
    box-shadow: var(--ring) var(--color-brand-primary);
  }

  .field :global(.smiley) {
    position: absolute;
    top: 5px;
    right: 5px;
  }

  /* Below the field, or above it where there is more room. */
  .field :global(.suggestions),
  .field :global(.picker) {
    position: absolute;
    z-index: 5;
  }

  .field :global(.suggestions) {
    top: calc(100% + 6px);
    left: 0;
    width: min(100%, 320px);
    max-height: 264px;
  }

  /* Without a gap, flush with the button that opens it: its line is the line of the picker. */
  .field :global(.picker) {
    top: 27px;
    right: 5px;
    width: 300px;
  }

  .field :global(.suggestions.upward),
  .field :global(.picker.upward) {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .char {
    font-size: var(--font-size-xl);
  }

  .name {
    font-family: var(--font-code);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 4;
  }

  .field :global(.picker .search) {
    width: 100%;
  }

  .grid {
    display: grid;
    flex: none;
    grid-template-columns: repeat(8, 1fr);
    max-height: 220px;
    margin-top: var(--space-6);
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
    margin: var(--space-6) var(--space-4) var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }
</style>
