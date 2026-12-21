<script lang="ts">
  // One row of a list: a session, a file in a tree, a commit, a hit. It is the row of a menu
  // (`MenuItem`) for everything that is listed: under the pointer a shimmer of pink runs in from
  // the left, and the one that is picked keeps it, stronger.
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLButtonAttributes, 'children'> {
    /** What the row is. A row that holds buttons of its own is no button itself. */
    tag?: 'button' | 'li' | 'div' | 'span';
    /** 28 pixels for what is dense, 32 for sessions, 44 with a second line. */
    size?: 'sm' | 'md' | 'two';
    /** The one that is picked. */
    current?: boolean;
    /** How deep it lies in a tree: its indent, with a fine line for every level. */
    depth?: number;
    /** Names of files, hashes: the font of code, one size smaller. */
    code?: boolean;
    /** Nothing happens on a click: no ground under the pointer. */
    still?: boolean;
    /** The element, for a caller that sets the focus or scrolls to it. */
    element?: HTMLElement;
    children: Snippet;
  }

  let {
    tag = 'button',
    size = 'sm',
    current = false,
    depth = 0,
    code = false,
    still = false,
    element = $bindable(),
    children,
    class: place,
    ...rest
  }: Props = $props();
</script>

<svelte:element
  this={tag}
  type={tag === 'button' ? 'button' : undefined}
  class={['row', size, { current, code, still, deep: depth > 0 }, place]}
  style:--depth={depth > 0 ? depth : undefined}
  bind:this={element}
  {...rest}
>
  {@render children()}
</svelte:element>

<style>
  .row {
    --indent: var(--space-16);
    position: relative;
    box-sizing: border-box;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    width: 100%;
    min-height: 28px;
    padding: 0 var(--space-8) 0 calc(var(--space-8) + var(--depth, 0) * var(--indent));
    font-family: inherit;
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
    text-align: left;
    /* The shimmer waits at the left, without width. It is the ground of the row itself: a layer
       of its own would lift the row over a menu that opens from the row above. */
    background: linear-gradient(
        90deg,
        color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent),
        transparent 75%
      )
      no-repeat left / 0 100%;
    border: 0;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background-size var(--motion-medium) var(--ease);
  }

  .md {
    min-height: 32px;
  }

  .two {
    min-height: 44px;
  }

  .code {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .still {
    cursor: default;
  }

  /* The lines of the tree, one for every level above the row. */
  .deep::after {
    content: '';
    position: absolute;
    inset: 0 auto 0 var(--space-8);
    width: calc(var(--depth) * var(--indent));
    background: repeating-linear-gradient(
      90deg,
      transparent 0 var(--space-4),
      var(--color-surface-line) var(--space-4) calc(var(--space-4) + 1px),
      transparent calc(var(--space-4) + 1px) var(--indent)
    );
    pointer-events: none;
  }

  /* What takes the room that is left and is cut at its end when it does not fit. */
  .row :global(.grow) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row:not(.still):hover {
    background-size: 100% 100%;
  }

  .row.current,
  .row[aria-current='true'],
  .row[aria-selected='true'] {
    color: var(--color-text-strong);
    background-image: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      transparent 90%
    );
    background-size: 100% 100%;
  }

  .row:focus-visible {
    outline: none;
    box-shadow: var(--ring) var(--color-brand-primary);
  }
</style>
