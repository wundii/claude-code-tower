<script lang="ts">
  // Stands in for a conversation while it is on its way (spec 0003, LD1): the shapes of what
  // a conversation is made of, in the places and sizes they have there. A message of the
  // user, an answer, the lines of tool calls, an answer with a block of code, and once more a
  // message with its answer. A light runs over the bars. It is there at once and only fades in:
  // a long conversation waits until it has been in sight (spec 0003, LD1).
  import type { Translate } from './i18n';

  let { t }: { t: Translate } = $props();

  /** How wide the name and the argument of a tool line are, in pixels. */
  const TOOLS = [
    { name: 34, argument: 260 },
    { name: 28, argument: 190 },
    { name: 34, argument: 320 },
  ];

  /** The lines of the block of code: how far in they start and how wide they are. */
  const CODE = [
    { indent: 0, width: 210 },
    { indent: 18, width: 300 },
    { indent: 18, width: 170 },
    { indent: 36, width: 240 },
    { indent: 0, width: 60 },
  ];
</script>

{#snippet text(widths: number[])}
  <div class="answer">
    {#each widths as width, index (index)}
      <span class="skeleton-bar" style:width="{width}%"></span>
    {/each}
  </div>
{/snippet}

<div class="skeleton" role="status" aria-label={t('console.loading')}>
  <div class="you"><span class="skeleton-bar" style:width="280px"></span></div>

  {@render text([94, 88, 52])}

  {#each TOOLS as tool (tool.argument)}
    <div class="tool">
      <i></i>
      <span class="skeleton-bar" style:width="{tool.name}px"></span>
      <span class="skeleton-bar" style:width="{tool.argument}px"></span>
    </div>
  {/each}

  {@render text([90, 64])}

  <div class="code">
    {#each CODE as line (line.width)}
      <span class="skeleton-bar" style:width="{line.width}px" style:margin-left="{line.indent}px"
      ></span>
    {/each}
  </div>

  {@render text([76])}

  <div class="you"><span class="skeleton-bar" style:width="150px"></span></div>

  {@render text([92, 84, 38])}
</div>

<style>
  /* The same gap and the same width as the entries of a conversation. */
  .skeleton {
    /* Over the conversation and cut at its edge: what does not fit a low window is left out,
       instead of making the empty conversation scroll. */
    position: absolute;
    inset: 24px 28px 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    overflow: hidden;
    opacity: 0;
    animation: appear var(--motion-fast) var(--ease) forwards;
  }

  .skeleton > * {
    flex: none;
    max-width: var(--conversation-width);
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  .skeleton-bar {
    max-width: 100%;
    height: 11px;
  }

  /* A message of the user: its bubble at the right, pale, with a line of text in it. */
  .you {
    align-self: flex-end;
    padding: var(--space-16);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-radius: var(--radius-lg) var(--radius-lg) var(--radius-xs) var(--radius-lg);
  }

  .you .skeleton-bar {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  /* An answer: lines of text as high as a line of the conversation. */
  .answer {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    width: 100%;
    padding: var(--space-6) 0;
  }

  /* A tool line: its frame, the dot of its state, its name and what it was called with. */
  .tool {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    width: 100%;
    height: 30px;
    padding: 0 var(--space-12);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  .tool i {
    flex: none;
    width: 7px;
    height: 7px;
    background: var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .tool .skeleton-bar {
    flex: 0 1 auto;
    height: 9px;
  }

  /* A block of code: its frame with lines that start at different depths. */
  .code {
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
    width: min(560px, 100%);
    padding: var(--space-16) var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .code .skeleton-bar {
    height: 9px;
  }
</style>
