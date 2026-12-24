<script lang="ts">
  // What is drawn of a diagram: Mermaid's SVG as part of the page, a drawing as an image. In
  // an image no script runs, nothing is loaded and its styles stay with it.
  import { svgAddress } from './diagramImage';
  import type { Diagram } from './mermaid';

  let { diagram }: { diagram: Diagram } = $props();
</script>

{#if diagram.picture !== undefined}
  <!-- Not draggable: the browser would drag the image instead of moving it in the room. -->
  <img
    src={svgAddress(diagram.picture)}
    alt=""
    draggable="false"
    style:max-width="{diagram.width}px"
    style:aspect-ratio="{diagram.width} / {diagram.height}"
  />
{:else}
  <!-- The SVG comes from Mermaid with `stricter`: no script, no links to other sites. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html diagram.svg}
{/if}
