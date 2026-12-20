<script lang="ts">
  // One setting: its name, what it does, and beside it the control that changes it.
  import type { Snippet } from 'svelte';

  let {
    title,
    hint,
    query = '',
    tall = false,
    below,
    children,
  }: {
    title: string;
    hint?: string;
    /** What is searched for; it is marked in the name. */
    query?: string;
    /** The control needs the whole width and stands below the name. */
    tall?: boolean;
    /** More about the setting, under its hint, e.g. what state it is in. */
    below?: Snippet;
    children: Snippet;
  } = $props();

  const hit = $derived.by(() => {
    const wanted = query.trim();
    const at = wanted === '' ? -1 : title.toLowerCase().indexOf(wanted.toLowerCase());

    return at < 0 ? null : { at, to: at + wanted.length };
  });
</script>

<section class="row" class:tall>
  <div class="what">
    <h4>
      {#if hit}{title.slice(0, hit.at)}<mark>{title.slice(hit.at, hit.to)}</mark>{title.slice(
          hit.to,
        )}{:else}{title}{/if}
    </h4>
    {#if hint}<p>{hint}</p>{/if}
    {#if below}{@render below()}{/if}
  </div>
  <div class="control">{@render children()}</div>
</section>

<style>
  .row {
    display: flex;
    gap: var(--space-10) var(--space-24);
    align-items: center;
    justify-content: space-between;
    padding: var(--space-12) 0;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .row:last-child {
    border-bottom: 0;
  }

  .tall {
    flex-direction: column;
    align-items: stretch;
  }

  .what {
    min-width: 0;
  }

  .control {
    flex: none;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    max-width: 60%;
  }

  .tall .control {
    display: block;
    max-width: none;
  }

  h4 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  mark {
    color: inherit;
    background: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-selected), transparent);
    border-radius: var(--radius-sm);
  }

  p {
    max-width: 58ch;
    margin: 1px 0 0;
    font-size: var(--font-size-md);
    line-height: 1.45;
    color: var(--color-text-muted);
  }
</style>
