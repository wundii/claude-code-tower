<script lang="ts">
  // The one surface of a menu that opens over the window: actions, a choice, a filter with a
  // search, suggestions. It hangs from a line of pink that runs out to the right, and falls from
  // it when it opens. Who needs a menu takes this surface and `MenuItem` for its rows, and only
  // says where it stands and how large it may get (design patterns, "Baustein: Menü").
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { MOTION_FAST, drop } from './motion';

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    /** The edge the menu hangs from: `bottom` for one that opens upwards. */
    from?: 'top' | 'bottom';
    /** The side its opener stands on: the line is strong there. `end` for a menu that is flush
     *  with the right edge of its opener. */
    align?: 'start' | 'end';
    /** More than rows: a heading, a search, a form. It gets more room at its edges and between
     *  its parts. */
    roomy?: boolean;
    /** The element, for a caller that sets the focus or measures. */
    element?: HTMLDivElement;
    children: Snippet;
  }

  let {
    from = 'top',
    align = 'start',
    roomy = false,
    element = $bindable(),
    children,
    class: place,
    ...rest
  }: Props = $props();
</script>

<div
  class={['panel', from, align, { roomy }, place]}
  bind:this={element}
  transition:drop={{ duration: MOTION_FAST, from }}
  {...rest}
>
  <div class="edge" aria-hidden="true"></div>
  <div class="body">{@render children()}</div>
</div>

<style>
  .panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-top: 0;
    border-radius: 0 0 var(--radius-md) var(--radius-md);
    box-shadow: var(--shadow-menu);
  }

  .panel.bottom {
    flex-direction: column-reverse;
    border-top: 1px solid var(--color-surface-line-strong);
    border-bottom: 0;
    border-radius: var(--radius-md) var(--radius-md) 0 0;
  }

  /* The line the menu hangs from: strong at the left, lost at the right. */
  .edge {
    flex: none;
    height: 2px;
    margin: 0 -1px;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent)
    );
    transform-origin: left;
    animation: run var(--motion-medium) var(--ease) both;
  }

  .end .edge {
    background: linear-gradient(
      270deg,
      var(--color-brand-primary),
      color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent)
    );
    transform-origin: right;
  }

  @keyframes run {
    from {
      transform: scaleX(0);
    }
  }

  /* What is too long scrolls below the line, which stays where it is. */
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: var(--space-6);
    overflow-y: auto;
  }

  .roomy .body {
    gap: var(--space-8);
    padding: var(--space-12) var(--space-8);
  }

  /* A search in a menu has a fine grey line, also while one writes in it: the pink belongs to
     the line the menu hangs from. */
  .body :global(.field.search),
  .body :global(.field.search:hover),
  .body :global(.field.search:focus-within) {
    border-bottom: 1px solid var(--color-surface-line-strong);
  }

  /* A line between groups of rows. */
  .body :global(hr) {
    flex: none;
    width: auto;
    height: 1px;
    margin: var(--space-6) var(--space-4);
    background: var(--color-surface-line-strong);
    border: 0;
  }
</style>
