<script lang="ts">
  // An answer that is still being written: every new word fades in. Words that are already
  // there stay as they are, so only what is new moves.
  import { words } from './streamingText';

  let { text }: { text: string } = $props();

  const parts = $derived(words(text));
</script>

{#each parts as part, index (index)}<span>{part}</span>{/each}

<style>
  span {
    animation: word var(--motion-medium) var(--ease) both;
  }

  @keyframes word {
    from {
      opacity: 0;
      filter: blur(4px);
    }
  }
</style>
