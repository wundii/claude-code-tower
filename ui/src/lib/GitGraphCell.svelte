<script lang="ts">
  // The part of the graph beside one commit (spec 0021, G1 to G3). A merge has a hollow dot.
  import type { GraphRow } from './bridge';
  import { dotX, drawnLines, laneColour, ROW_HEIGHT } from './gitGraph';

  let { row, width, merge }: { row: GraphRow; width: number; merge: boolean } = $props();
</script>

<svg aria-hidden="true" {width} height={ROW_HEIGHT} fill="none">
  {#each drawnLines(row) as line, index (index)}
    <path d={line.path} stroke={line.colour} stroke-width="1.8" />
  {/each}
  <circle
    cx={dotX(row)}
    cy={ROW_HEIGHT / 2}
    r={merge ? 3.6 : 4.2}
    fill={merge ? 'var(--color-surface-ink)' : laneColour(row.colour)}
    stroke={laneColour(row.colour)}
    stroke-width={merge ? 1.8 : 0}
  />
</svg>

<style>
  svg {
    flex: none;
    display: block;
  }
</style>
