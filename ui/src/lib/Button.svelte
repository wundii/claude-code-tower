<script lang="ts">
  // The one button of the window. Its kind says what it means, not how it should look: what a
  // component needs it picks by meaning, and writes no style for a button of its own. The kinds,
  // sizes and when to take which are described in the design patterns of the docs.
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /**
   * - `primary`: the one main action of a view or a dialog, at most once on a surface.
   * - `urgent`: only the answer to a request of Claude.
   * - `default`: everything else that does something.
   * - `quiet`: actions in bars and rows that should not ask for attention.
   * - `danger`: deletes, discards or stops what does not come back.
   * - `link`: leads somewhere else instead of doing something; stands within text.
   * - `soft`: names a state in the head of the window and leads to it: the branch, what there
   *   is to pull, the merge requests. A quiet ground without an outline.
   */
  export type ButtonVariant =
    'primary' | 'urgent' | 'default' | 'quiet' | 'danger' | 'link' | 'soft';
  /**
   * A colour that says something, for a `default` or a `quiet` button: `info` leads to or tells
   * of something, `success` is done or approves, `warning` wants a look before it is pressed.
   */
  export type ButtonTone = 'info' | 'success' | 'warning';
  /** 24, 28 and 36 pixels high: dense bars and rows, the usual case, the foot of a dialog. */
  export type ButtonSize = 'sm' | 'md' | 'lg';

  interface Props extends Omit<HTMLButtonAttributes, 'children'> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    tone?: ButtonTone;
    /**
     * One choice out of several in a row, or the menu of a filter: only a word, and a line
     * below it while it is on or open.
     */
    filter?: boolean;
    /**
     * Something that is on or off, in a row of filters: a word with a small slider in front of
     * it. It needs `pressed`.
     */
    toggle?: boolean;
    /** Only an icon, as wide as high. It needs a `label`. */
    icon?: boolean;
    /** A button that stays on until it is pressed again. Leave it out for all others. */
    pressed?: boolean;
    /** A number behind the text: how many a filter leaves. */
    count?: number | string;
    /** What an icon alone does: the name for screen readers and the tooltip. */
    label?: string;
    /** The element, for a caller that sets the focus. */
    element?: HTMLButtonElement;
    children: Snippet;
  }

  let {
    variant = 'default',
    size = 'md',
    tone,
    filter = false,
    toggle = false,
    icon = false,
    pressed,
    count,
    label,
    element = $bindable(),
    children,
    class: place,
    ...rest
  }: Props = $props();
</script>

<button
  type="button"
  class={['button', variant, size, tone && `tone ${tone}`, { filter, toggle, icon }, place]}
  aria-pressed={pressed}
  aria-label={label}
  title={label}
  bind:this={element}
  {...rest}
>
  {#if toggle}<span class="slider" aria-hidden="true"
    ></span>{/if}{@render children()}{#if count !== undefined}<span class="count">
      {count}
    </span>{/if}
</button>

<style>
  .button {
    display: inline-flex;
    flex: none;
    gap: var(--space-6);
    align-items: center;
    justify-content: center;
    height: 28px;
    padding: 0 var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    line-height: 1;
    color: var(--color-text-normal);
    white-space: nowrap;
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    cursor: pointer;
    transition:
      color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  .button :global(svg) {
    flex: none;
  }

  .count {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .button:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }

  /* Sizes. */
  .sm {
    gap: var(--space-4);
    height: 24px;
    padding: 0 var(--space-8);
  }

  .lg {
    gap: var(--space-8);
    height: 36px;
    padding: 0 var(--space-16);
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
  }

  .icon {
    width: 28px;
    padding: 0;
  }

  .icon.sm {
    width: 24px;
  }

  .icon.lg {
    width: 36px;
  }

  /* Kinds. */
  .default:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .quiet {
    color: var(--color-text-muted);
    border-color: transparent;
  }

  .quiet:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .primary,
  .urgent {
    font-weight: var(--font-weight-strong);
    color: var(--color-surface-ink);
    border: 0;
  }

  .primary {
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary),
      var(--color-brand-secondary-end)
    );
  }

  .primary:hover:not(:disabled) {
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
  }

  .urgent {
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
  }

  .urgent:hover:not(:disabled) {
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
  }

  .danger {
    color: var(--color-feedback-error);
    border-color: color-mix(in srgb, var(--color-feedback-error) var(--tint-line), transparent);
  }

  .danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-feedback-error) var(--tint-soft), transparent);
    border-color: var(--color-feedback-error);
  }

  .link {
    height: auto;
    padding: 0;
    color: var(--color-brand-secondary-end);
    border: 0;
    border-radius: var(--radius-xs);
  }

  .link:hover:not(:disabled) {
    color: var(--color-text-strong);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .soft {
    background: var(--color-surface-hover);
    border-color: transparent;
  }

  .soft:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
  }

  /* Tones: the colour of the text, and of the outline where there is one. */
  .info {
    --tone: var(--color-brand-secondary-end);
  }

  .success {
    --tone: var(--color-feedback-success);
  }

  .warning {
    --tone: var(--color-signal-your-turn);
  }

  .tone,
  .tone:hover:not(:disabled) {
    color: var(--tone);
  }

  .default.tone {
    border-color: color-mix(in srgb, var(--tone) var(--tint-line), transparent);
  }

  .default.tone:hover:not(:disabled) {
    border-color: var(--tone);
  }

  .quiet.tone:hover:not(:disabled) {
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
  }

  .soft.tone {
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
  }

  .soft.tone:hover:not(:disabled) {
    background: color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
  }

  /* On, for a button that stays on: the same in every kind. */
  .button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-color: var(--color-brand-secondary);
  }

  .soft[aria-pressed='true'] {
    border-color: transparent;
    border-bottom-color: var(--color-brand-secondary);
  }

  /* Open, for a button whose menu is open: it takes the ground of the menu, and the line the menu
     hangs from lies just outside it, so the word keeps its air. `data-opens="up"` for a menu
     that opens above the button. The line says where the focus is, so the ring stays away. */
  .button[aria-haspopup][aria-expanded='true'] {
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
    border-color: transparent;
    border-radius: var(--radius-md) var(--radius-md) 0 0;
    outline: none;
  }

  .button[aria-haspopup][aria-expanded='true'],
  .filter:hover:not(:disabled),
  .filter[aria-pressed='true'] {
    position: relative;
  }

  .button[aria-haspopup][aria-expanded='true']::after,
  .filter:hover:not(:disabled)::after,
  .filter[aria-pressed='true']::after {
    position: absolute;
    right: -1px;
    bottom: -3px;
    left: -1px;
    height: 2px;
    content: '';
    background: var(--color-brand-primary);
  }

  .button[aria-haspopup][aria-expanded='true'][data-opens='up'] {
    border-radius: 0 0 var(--radius-md) var(--radius-md);
  }

  .button[aria-haspopup][aria-expanded='true'][data-opens='up']::after {
    top: -3px;
    bottom: auto;
  }

  /* A filter: no box, only the word. What is on or open is bright and has the line of the
     search below it. The line lies below the box, where the line of a menu lies too. */
  .filter,
  .filter:hover:not(:disabled) {
    padding: 0 var(--space-4);
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
  }

  .filter:not(.tone) {
    color: var(--color-text-muted);
  }

  .filter:hover:not(:disabled) {
    color: var(--color-text-strong);
  }

  /* A filter has no border at its sides, and a hidden one of 2px below. */
  .filter[aria-haspopup][aria-expanded='true']::after,
  .filter:hover:not(:disabled)::after,
  .filter[aria-pressed='true']::after {
    right: 0;
    bottom: -4px;
    left: 0;
  }

  .filter:hover:not(:disabled):not([aria-pressed='true'], [aria-expanded='true'])::after {
    background: var(--color-surface-line-strong);
  }

  .filter[aria-haspopup][aria-expanded='true'],
  .filter[aria-haspopup][aria-expanded='true'][data-opens='up'],
  .filter[aria-pressed='true'],
  .filter[aria-pressed='true']:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: none;
  }

  /* A switch among filters: a word, and in front of it a slider that says whether it is on. No
     line: the line belongs to what is chosen and to what is open. */
  .toggle,
  .toggle:hover:not(:disabled),
  .toggle[aria-pressed='true'] {
    padding: 0 var(--space-4);
    background: none;
    border-color: transparent;
    border-radius: 0;
  }

  .toggle:not(.tone) {
    color: var(--color-text-muted);
  }

  .toggle:hover:not(:disabled),
  .toggle[aria-pressed='true'] {
    color: var(--color-text-strong);
  }

  .slider {
    position: relative;
    flex: none;
    width: 20px;
    height: 10px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    transition: background-color var(--motion-fast) var(--ease);
  }

  .slider::after {
    content: '';
    position: absolute;
    top: 1px;
    left: 1px;
    width: 8px;
    height: 8px;
    background: var(--color-text-muted);
    border-radius: var(--radius-full);
    transition:
      transform var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  .toggle[aria-pressed='true'] .slider {
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
  }

  .toggle[aria-pressed='true'] .slider::after {
    background: var(--color-brand-primary);
    transform: translateX(10px);
  }
</style>
