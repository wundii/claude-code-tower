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
   */
  export type ButtonVariant = 'primary' | 'urgent' | 'default' | 'quiet' | 'danger' | 'link';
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
    /** Round at the ends: one choice out of several in a row, a filter. */
    pill?: boolean;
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
    pill = false,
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
  class={['button', variant, size, tone && `tone ${tone}`, { pill, icon }, place]}
  aria-pressed={pressed}
  aria-label={label}
  title={label}
  bind:this={element}
  {...rest}
>
  {@render children()}{#if count !== undefined}<span class="count">{count}</span>{/if}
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

  .pill {
    border-radius: var(--radius-full);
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

  /* On, for a button that stays on, and open, for one whose popup is open: the same in every
     kind. */
  .button[aria-haspopup][aria-expanded='true'],
  .button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-color: var(--color-brand-secondary);
  }
</style>
