<script lang="ts">
  // A worktree the session made, below the line of the call that made it (spec 0034, K1 to
  // K6): its folder, where it started and every file that differs from there, drawn like the
  // changes of a Bash command. The core reads it anew after each step; the card only draws.
  import BashChanges from './BashChanges.svelte';
  import type { Locale, Worktree } from './bridge';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';
  import type { LinePlace } from './linePlace';

  let {
    worktree,
    locale,
    query = '',
    t,
    onOpenFile,
  }: {
    worktree: Worktree;
    locale: Locale;
    /** The text the search stands at here. */
    query?: string;
    t: Translate;
    /** Shows the file in the viewer, at these lines if given. */
    onOpenFile: (path: string, place?: LinePlace | null) => void;
  } = $props();

  const read = $derived(
    worktree.readSeconds == null ? null : commitTime(worktree.readSeconds, locale),
  );
  const state = $derived.by(() => {
    if (worktree.gone) {
      return read === null
        ? t('console.worktree.gone')
        : t('console.worktree.gone_read', { time: read });
    }
    return read === null ? null : t('console.worktree.read', { time: read });
  });
  const files = $derived(worktree.changes.files.length + worktree.changes.more);
</script>

<section class="worktree" class:gone={worktree.gone} aria-label={t('console.worktree.title')}>
  <div class="top">
    <svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="4" cy="3.5" r="1.6" />
      <circle cx="4" cy="12.5" r="1.6" />
      <circle cx="12" cy="6" r="1.6" />
      <path d="M4 5.1v5.8M12 7.6c0 2.4-2.2 3-6.4 3.6" />
    </svg>
    <span class="name">{t('console.worktree.title')}</span>
    <span class="where" title={worktree.folder}>
      <span class="folder">{worktree.folder}</span>
      {#if worktree.start}
        <span class="from">· {t('console.worktree.from', { start: worktree.start })}</span>
      {/if}
    </span>
    {#if files > 0}
      <span class="counts">
        <span class="added">+{worktree.added}</span>
        <span class="removed">−{worktree.removed}</span>
      </span>
    {/if}
  </div>
  {#if files > 0}
    <div class="files">
      <BashChanges
        changes={worktree.changes}
        projectPath={worktree.folder}
        {query}
        {t}
        {onOpenFile}
      />
    </div>
  {:else if !worktree.gone && read !== null}
    <p class="empty">{t('console.worktree.no_changes')}</p>
  {/if}
  {#if state}
    <p class="foot">{state}</p>
  {/if}
</section>

<style>
  /* A card with the accent of a worktree on its left edge. */
  .worktree {
    min-width: 0;
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-left: 3px solid var(--color-brand-secondary);
    border-radius: var(--radius-lg);
  }

  .worktree.gone {
    border-left-color: var(--color-surface-line-strong);
  }

  .top {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 34px;
    padding: 0 var(--space-12);
    font-size: var(--font-size-md);
    white-space: nowrap;
  }

  .icon {
    flex: none;
    width: 15px;
    height: 15px;
    fill: none;
    stroke: var(--color-brand-secondary);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .name {
    flex: none;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .where {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .folder {
    color: var(--color-text-muted);
  }

  .counts {
    display: flex;
    flex: none;
    gap: var(--space-8);
    margin-left: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
  }

  .added {
    color: var(--color-feedback-success);
  }

  .removed {
    color: var(--color-feedback-error);
  }

  .files {
    padding: 0 var(--space-12) var(--space-10) 0;
  }

  .empty,
  .foot {
    margin: 0;
    padding: var(--space-8) var(--space-12);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    border-top: 1px solid var(--color-surface-line);
  }

  .empty {
    color: var(--color-text-muted);
  }
</style>
