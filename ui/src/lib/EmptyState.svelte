<script lang="ts">
  // A title with a quieter explanation below it, for areas that have nothing to show yet.
  let { title, hint }: { title: string; hint: string } = $props();
</script>

<div class="empty-state">
  <h2>{title}</h2>
  <p>{hint}</p>
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  h2 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  p {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }
</style>
