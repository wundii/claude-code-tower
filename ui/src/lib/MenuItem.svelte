<script lang="ts">
  // One row of a menu: something to do or one of several to pick. Under the pointer, and where
  // the keyboard is, a shimmer of pink runs in from the left. The surface is `MenuPanel`.
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLButtonAttributes, 'children'> {
    /** An icon in front of the word, 14 pixels. */
    icon?: Snippet;
    /** The one that is picked: its word is pink and a check stands at the end. */
    checked?: boolean;
    /** Deletes, discards or stops what does not come back. */
    danger?: boolean;
    /** Where the keyboard is, for a menu that is walked with the arrow keys. */
    active?: boolean;
    /** A shortcut or a count at the end of the row. */
    hint?: string;
    /** A second line below the word that says what the row does. */
    note?: Snippet;
    /** The element, for a caller that sets the focus or scrolls to it. */
    element?: HTMLButtonElement;
    children: Snippet;
  }

  let {
    icon,
    checked = false,
    danger = false,
    active = false,
    hint,
    note,
    element = $bindable(),
    children,
    class: place,
    ...rest
  }: Props = $props();
</script>

<button
  type="button"
  class={['item', { checked, danger, active, two: note !== undefined }, place]}
  bind:this={element}
  {...rest}
>
  {#if icon}<span class="icon">{@render icon()}</span>{/if}
  <span class="words">
    <span class="word">{@render children()}</span>
    {#if note}<span class="note">{@render note()}</span>{/if}
  </span>
  {#if hint !== undefined}<span class="hint">{hint}</span>{/if}
  {#if checked}
    <svg class="check" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 6.5l2.8 2.8L10 3.5" stroke="currentColor" stroke-width="1.6" />
    </svg>
  {/if}
</button>

<style>
  .item {
    box-sizing: border-box;
    display: flex;
    flex: none;
    gap: var(--space-10);
    align-items: center;
    width: 100%;
    min-height: 32px;
    padding: 0 var(--space-10);
    font: inherit;
    color: var(--color-text-strong);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-sm);
  }

  .item:hover:not(:disabled),
  .item:focus-visible,
  .item.active {
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent),
      transparent
    );
  }

  .item:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }

  .icon {
    display: inline-flex;
    flex: none;
    color: var(--color-text-muted);
    transition: color var(--motion-fast) var(--ease);
  }

  .item:hover:not(:disabled) .icon,
  .item:focus-visible .icon,
  .item.active .icon {
    color: var(--color-brand-primary);
  }

  .words {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .word,
  .note {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .two {
    min-height: 44px;
  }

  .note {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .hint {
    flex: none;
    padding-left: var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .checked .word,
  .check {
    color: var(--color-brand-primary);
  }

  .check {
    flex: none;
    margin-left: var(--space-16);
  }

  .danger,
  .danger .icon,
  .danger:hover:not(:disabled) .icon {
    color: var(--color-feedback-error);
  }
</style>
