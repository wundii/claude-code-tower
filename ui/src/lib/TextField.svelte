<script lang="ts">
  // The one field for a line of text. A field to fill in has a frame; a search is only a line to
  // write on. Both turn pink while the keyboard is in them. Who needs a field takes this one and
  // writes no style for a field of its own: only where it stands and how wide it is. The forms,
  // sizes and when to take which are described in the design patterns of the docs.
  import type { Snippet } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';

  /** 24, 28 and 36 pixels high, as the button: dense bars and rows, the usual case, dialogs. */
  export type TextFieldSize = 'sm' | 'md' | 'lg';

  interface Props extends Omit<HTMLInputAttributes, 'size' | 'value' | 'children'> {
    value?: string;
    size?: TextFieldSize;
    /** A field that searches or filters: a lens in front and a line instead of a frame. */
    search?: boolean;
    /** What the button that empties a search does. Without it there is no such button. */
    clear?: string;
    /** Set in the font of code: addresses, patterns, keys. */
    code?: boolean;
    /** Neither frame nor line: the field of a search bar, whose bar already is the frame. */
    bare?: boolean;
    /** What stands behind the text: a count, a shortcut. */
    trailing?: Snippet;
    /** The element, for a caller that sets the focus. */
    element?: HTMLInputElement;
  }

  let {
    value = $bindable(''),
    size = 'md',
    search = false,
    clear,
    code = false,
    bare = false,
    trailing,
    element = $bindable(),
    type,
    class: place,
    ...rest
  }: Props = $props();

  /** Empties the field the way typing would, so that every listener of the caller hears it. */
  function empty() {
    if (element === undefined) return;

    element.value = '';
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.focus();
  }
</script>

<label class={['field', size, { search, code, bare }, place]}>
  {#if search}
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
      <path
        d="M9.2 9.2L12.5 12.5"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </svg>
  {/if}
  <input
    type={type ?? (search ? 'search' : 'text')}
    autocomplete="off"
    spellcheck="false"
    bind:this={element}
    bind:value
    {...rest}
  />
  {#if trailing}{@render trailing()}{/if}
  {#if clear !== undefined && value !== ''}
    <button type="button" class="clear" aria-label={clear} title={clear} onclick={empty}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
        <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
  {/if}
</label>

<style>
  .field {
    box-sizing: border-box;
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    min-width: 0;
    height: 28px;
    padding: 0 var(--space-8);
    font-size: var(--font-size-md);
    color: var(--color-text-strong);
    cursor: text;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition:
      border-color var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  .field:hover {
    border-color: var(--color-text-faint);
  }

  .field:focus-within {
    border-color: var(--color-brand-primary);
    box-shadow: var(--ring) var(--color-brand-primary);
  }

  .field:has(input:disabled) {
    cursor: not-allowed;
    border-color: var(--color-surface-line-strong);
    opacity: var(--opacity-disabled);
  }

  .field > svg {
    flex: none;
    color: var(--color-text-faint);
  }

  input {
    flex: 1;
    width: 100%;
    min-width: 0;
    height: 100%;
    padding: 0;
    font: inherit;
    color: inherit;
    color-scheme: dark;
    background: none;
    border: 0;
    outline: none;
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  /* The cross the browser draws into a search: the field has its own. */
  input::-webkit-search-cancel-button {
    display: none;
  }

  /* Sizes */
  .sm {
    gap: var(--space-4);
    height: 24px;
    padding: 0 var(--space-6);
    font-size: var(--font-size-sm);
  }

  .lg {
    gap: var(--space-8);
    height: 36px;
    padding: 0 var(--space-12);
  }

  .code {
    font-family: var(--font-code);
    font-variant-ligatures: none;
  }

  /* A search: only the line to write on, in colour while it has the keyboard. */
  .search {
    gap: var(--space-8);
    padding: 0;
    background: none;
    border: 0;
    border-bottom: 2px solid var(--color-surface-line-strong);
    border-radius: 0;
  }

  .search:hover {
    border-color: var(--color-text-faint);
  }

  .search:focus-within {
    border-color: var(--color-brand-primary);
    box-shadow: none;
  }

  .search.lg {
    gap: var(--space-12);
    font-size: var(--font-size-lg);
  }

  /* Inside a bar that already is the frame. */
  .bare,
  .bare:hover,
  .bare:focus-within {
    padding: 0;
    background: none;
    border: 0;
    box-shadow: none;
  }

  .clear {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    color: var(--color-text-faint);
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-sm);
    transition:
      color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  .clear:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }
</style>
