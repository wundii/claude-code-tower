<script lang="ts">
  // The one mark of the window: a small label that says something and does nothing. It is a
  // quiet grey label; what it means is a stroke of colour at its left edge, and the word stays
  // in the colour of text. Who needs a mark takes this one and writes no style of its own. The
  // forms, tones and when to take which are described in the design patterns of the docs.
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  /**
   * What the mark means. Without a tone it only says what something is.
   * - `info`: leads to or names something: a branch, a source, an author.
   * - `success`: done, approved, up to date.
   * - `warning`: wants a look: outdated, waiting, your turn.
   * - `danger`: failed, in conflict, deleted.
   * - `urgent`: only for what waits for the user.
   */
  export type BadgeTone = 'info' | 'success' | 'warning' | 'danger' | 'urgent';

  interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
    tone?: BadgeTone;
    /** What is literally called so: a branch, a tag, a version, a number, a key. */
    code?: boolean;
    /** A number that should be noticed: filled with the colour of the tone. */
    count?: boolean;
    /** One letter for the state of a file. */
    letter?: boolean;
    /** Makes the mark a filter that is set: it can be taken away. Needs `removeLabel`. */
    onremove?: () => void;
    /** What the cross does: the name for screen readers and the tooltip. */
    removeLabel?: string;
    children: Snippet;
  }

  let {
    tone,
    code = false,
    count = false,
    letter = false,
    onremove,
    removeLabel,
    children,
    class: place,
    ...rest
  }: Props = $props();
</script>

<span
  class={['badge', tone, { code, count, letter, set: onremove !== undefined }, place]}
  {...rest}
>
  <span class="text">{@render children()}</span>{#if onremove}
    <button type="button" aria-label={removeLabel} title={removeLabel} onclick={onremove}>
      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 14 14" fill="none">
        <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </button>
  {/if}
</span>

<style>
  .badge {
    --tone: var(--color-text-muted);
    /* Where the ground runs out to: a mark without a meaning ends in grey. */
    --end: var(--color-surface-hover);

    box-sizing: border-box;
    display: inline-flex;
    flex: none;
    gap: var(--space-4);
    align-items: center;
    max-width: 100%;
    height: 18px;
    padding: 0 var(--space-6);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-normal);
    line-height: 1;
    color: var(--color-text-normal);
    white-space: nowrap;
    vertical-align: middle;
    /* The ground takes up the stroke: its colour stands at the edge and gets softer. */
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--tone) var(--tint-selected), transparent),
      var(--end)
    );
    border-left: 2px solid var(--tone);
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  }

  .info {
    --tone: var(--color-brand-secondary-end);
  }

  .success {
    --tone: var(--color-feedback-success);
  }

  .warning {
    --tone: var(--color-signal-your-turn);
  }

  .danger {
    --tone: var(--color-feedback-error);
  }

  .urgent {
    --tone: var(--color-signal-needs-you);
  }

  /* A mark with a meaning stays in its colour to its end. */
  .info,
  .success,
  .warning,
  .danger,
  .urgent {
    --end: color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
  }

  /* A long name is cut where the place of the mark ends. */
  .text {
    display: inline-flex;
    gap: var(--space-4);
    align-items: center;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* An icon in front of the word carries the colour, as the stroke does. */
  .text :global(svg) {
    flex: none;
    color: var(--tone);
  }

  .code {
    font-family: var(--font-code);
    font-variant-ligatures: none;
  }

  .count {
    justify-content: center;
    min-width: 18px;
    padding: 0 var(--space-4);
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: var(--tone);
    border-left: 0;
    border-radius: var(--radius-sm);
  }

  .letter {
    justify-content: center;
    width: 18px;
    padding: 0;
    font-weight: var(--font-weight-bold);
    background: linear-gradient(
      0deg,
      color-mix(in srgb, var(--tone) var(--tint-selected), transparent),
      var(--end)
    );
    border-bottom: 2px solid var(--tone);
    border-left: 0;
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  }

  /* A filter that is set: the colour of what is pressed. */
  .set {
    padding-right: var(--space-2);
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-left-color: var(--color-brand-secondary);
  }

  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    padding: 0;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-sm);
    opacity: var(--opacity-muted);
    transition: opacity var(--motion-fast) var(--ease);
  }

  button:hover {
    opacity: 1;
  }
</style>
