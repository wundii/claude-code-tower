<script lang="ts">
  // For tests: the bar of the search as the head of the session shows it, only while open.
  import type { Translate } from './i18n';
  import SessionSearchBar from './SessionSearchBar.svelte';
  import type { SessionSearchState } from './sessionSearch.svelte';

  let { search, t }: { search: SessionSearchState; t: Translate } = $props();
</script>

{#if search.shown}
  <SessionSearchBar {search} {t} onClose={() => search.close()} />
{/if}
