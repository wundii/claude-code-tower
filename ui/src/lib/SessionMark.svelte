<script lang="ts">
  // A small sign at a session: it is pinned, it is muted, or it writes to the same files as
  // another session. The side bar and the overview of a project show the same signs.
  let {
    kind,
    label,
    title = label,
  }: {
    kind: 'pinned' | 'muted' | 'conflict';
    /** What the sign means, for screen readers. */
    label: string;
    /** The tooltip, if it says more than the label. */
    title?: string;
  } = $props();
</script>

{#if kind === 'pinned'}
  <svg
    class="mark"
    role="img"
    aria-label={label}
    width="10"
    height="12"
    viewBox="0 0 10 12"
    fill="none"
  >
    <title>{title}</title>
    <path
      d="M3 1h4l-.5 3.5L8.5 7h-7l2-2.5L3 1Z"
      fill="currentColor"
      stroke="currentColor"
      stroke-linejoin="round"
    />
    <path d="M5 7v4" stroke="currentColor" stroke-linecap="round" />
  </svg>
{:else if kind === 'muted'}
  <svg
    class="mark"
    role="img"
    aria-label={label}
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
  >
    <title>{title}</title>
    <path
      d="M3 8.5v-3a3 3 0 0 1 6 0v3l1 1H2l1-1ZM5 11h2"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M1.5 1.5l9 9" stroke="currentColor" stroke-linecap="round" />
  </svg>
{:else}
  <!-- What the tooltip says stands in it alone, so that the row is named after its own
       session. -->
  <span class="conflict" role="img" aria-label={label} {title}>
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M6 1.5 11 10.5H1L6 1.5Z" stroke="currentColor" stroke-linejoin="round" />
      <path d="M6 5v2.5M6 9v.2" stroke="currentColor" stroke-linecap="round" />
    </svg>
  </span>
{/if}

<style>
  .mark {
    flex: none;
    color: var(--color-text-muted);
  }

  .conflict {
    flex: none;
    display: grid;
    color: var(--color-brand-highlight);
  }
</style>
