<script lang="ts">
  // A picture in a line of Markdown. It is shown where pictures can be loaded and the picture
  // exists; otherwise its description stands for it, like a link.
  import { imageLoader } from './markdownImages';

  let { source, description }: { source: string; description: string } = $props();

  const load = imageLoader();
  const picture = $derived(load ? load(source).catch(() => null) : null);
</script>

{#snippet described()}<span class="link" title={source}>{description}</span>{/snippet}

{#if picture}
  {#await picture}{@render described()}{:then url}{#if url !== null}<img
        src={url}
        alt={description}
        title={description}
      />{:else}{@render described()}{/if}{/await}
{:else}{@render described()}{/if}

<style>
  img {
    max-width: 100%;
    height: auto;
    vertical-align: middle;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  /* Like a link: where it leads shows as its tooltip. */
  .link {
    color: var(--color-signal-working);
    text-decoration: underline;
    text-decoration-color: color-mix(
      in srgb,
      var(--color-signal-working) var(--tint-line),
      transparent
    );
    text-underline-offset: 3px;
  }
</style>
