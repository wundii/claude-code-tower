<script lang="ts">
  // A diff over one file or several, as text of its own: what a stash contains, or a block
  // of an answer. Each file has a head with its name, its lines are drawn like in any diff.
  import { heightOf } from './diffLines';
  import { diffParts } from './diffParts';
  import DiffView from './DiffView.svelte';
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';

  let {
    diff,
    lazy = false,
    t,
  }: {
    diff: string;
    /** Draws a file only once it comes into sight; a stash can hold many long ones. */
    lazy?: boolean;
    t: Translate;
  } = $props();

  const parts = $derived(diffParts(diff));
  /** The parts that have been in sight, by their place. */
  let seen = $state<Record<number, boolean>>({});
</script>

{#each parts as part, index (index)}
  {#if part.path !== null}
    <div class="head">
      <span class="path" title={part.path}>{part.path}</span>
      <span class="what">
        {part.change === 'renamed'
          ? t('git_log.detail.renamed', { path: part.before ?? '' })
          : t(`console.changes.${part.change}`)}
      </span>
      <span class="counts">
        {#if part.lines.added > 0}<span class="added">+{part.lines.added}</span>{/if}
        {#if part.lines.removed > 0}<span class="removed">−{part.lines.removed}</span>{/if}
      </span>
    </div>
  {/if}
  {#if part.lines.rows.length === 0}
    <!-- Only the name or the mode changed; the head says it. -->
  {:else if lazy}
    <div
      class="lines"
      style:min-height="{heightOf(part.lines.rows)}px"
      use:whenInSight={() => (seen[index] = true)}
    >
      {#if seen[index]}{@render view(part)}{/if}
    </div>
  {:else}
    <div class="lines">{@render view(part)}</div>
  {/if}
{/each}

{#snippet view(part: (typeof parts)[number])}
  <DiffView lines={part.lines} numbered={part.numbered} language={part.language} {t} />
{/snippet}

<style>
  .head {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-height: 32px;
    padding: 0 var(--space-16);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    white-space: nowrap;
    background: var(--color-editor-gutter);
    border-block: 1px solid var(--color-editor-line);
  }

  .head:first-child {
    border-top: 0;
  }

  .path {
    min-width: 0;
    overflow: hidden;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    user-select: text;
  }

  .what {
    flex: none;
    color: var(--color-editor-text);
  }

  .counts {
    display: flex;
    flex: none;
    gap: var(--space-8);
    margin-left: auto;
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  .lines {
    overflow-x: auto;
  }
</style>
