<script lang="ts">
  // Two parts of a dialog that share its room, side by side or one above the other, with a
  // line between them that can be dragged (spec 0030, SV2).
  import type { Snippet } from 'svelte';
  import { DialogSplit } from './dialogLayout.svelte';
  import Splitter from './Splitter.svelte';

  let {
    split,
    stacked = false,
    label,
    first,
    second,
  }: {
    split: DialogSplit;
    /** One above the other instead of side by side. */
    stacked?: boolean;
    /** What the line between the two changes. */
    label: string;
    first: Snippet;
    second: Snippet;
  } = $props();

  let room = $state<HTMLDivElement>();

  function place(): DOMRect | undefined {
    return room?.getBoundingClientRect();
  }
</script>

<div class="room" class:stacked bind:this={room}>
  <div class="part" style:flex="0 0 {split.share * 100}%">{@render first()}</div>
  <Splitter
    width={split.share}
    min={DialogSplit.MIN}
    max={DialogSplit.MAX}
    {label}
    {stacked}
    origin={() => (stacked ? place()?.top : place()?.left) ?? 0}
    unit={() => (stacked ? place()?.height : place()?.width) || 1}
    onResize={(share) => split.resize(share)}
    onReset={() => split.reset()}
  />
  <div class="part rest">{@render second()}</div>
</div>

<style>
  .room {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  .room.stacked {
    flex-direction: column;
  }

  .part {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .rest {
    flex: 1;
  }

  /* What a part shows fills it and scrolls inside, however long it is. */
  .part > :global(*) {
    flex: 1;
    min-height: 0;
    max-width: none;
  }
</style>
