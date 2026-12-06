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
    gap: 6px;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  p {
    margin: 0;
    font-size: 13px;
    color: var(--color-text-muted);
  }
</style>
