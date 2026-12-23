<script lang="ts">
  // The board of the departures, on the start page and in the overview of a project: a row
  // with the names of its columns, and below it one `li` for every flight.
  import type { Snippet } from 'svelte';

  let {
    label,
    captions,
    children,
  }: {
    /** What the list holds, for screen readers. */
    label: string;
    /** The names of the columns. */
    captions: Snippet;
    children: Snippet;
  } = $props();
</script>

<div class="board">
  <div class="captions" aria-hidden="true">{@render captions()}</div>
  <ul aria-label={label}>{@render children()}</ul>
</div>

<style>
  /* The rim runs through Tower's colours, and the board glows a little. */
  .board {
    padding: var(--space-8);
    background:
      linear-gradient(var(--color-surface-panel), var(--color-surface-panel)) padding-box,
      linear-gradient(
          90deg,
          var(--color-brand-primary),
          var(--color-brand-primary-end) 60%,
          var(--color-brand-highlight)
        )
        border-box;
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  .captions {
    display: flex;
    gap: var(--space-16);
    padding: var(--space-4) var(--space-8) var(--space-8);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
  }

  ul {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  ul > :global(li) {
    padding: var(--space-4) 0;
    border-top: 1px solid var(--color-surface-line);
  }

  ul > :global(li:last-child) {
    padding-bottom: 0;
  }

  .board :global(.flight) {
    gap: var(--space-16);
  }

  /* The columns every board has: when, and where to with a line below. */
  ul :global(.when) {
    color: var(--color-text-muted);
  }

  .board :global(.to) {
    flex: 1;
    min-width: 0;
  }

  ul :global(.to b),
  ul :global(.line) {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  ul :global(.to b) {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  ul :global(.line) {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  /* A narrow board does without the time: where to counts more. */
  @container (max-width: 640px) {
    .board :global(.when) {
      display: none;
    }
  }
</style>
