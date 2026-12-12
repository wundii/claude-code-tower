<script lang="ts">
  // What happened to a file of a session (spec 0019, D7): how it differs from the last
  // commit, or, if nothing differs any more or Git cannot compare the file, what the session
  // itself wrote to it, edit by edit. The files view and the timeline both show it.
  import type { FileDiff, Locale } from './bridge';
  import DiffView from './DiffView.svelte';
  import type { Translate } from './i18n';

  let {
    diff,
    written,
    locale,
    t,
    onShowCommand,
  }: {
    /** `undefined` while on its way, `null` if the session is gone. */
    diff: FileDiff | null | undefined;
    /** The session wrote to the file, so "no difference" needs an explanation. */
    written: boolean;
    locale: Locale;
    t: Translate;
    /** Shows the tool call of an edit. */
    onShowCommand: (toolId: string) => void;
  } = $props();

  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );
</script>

{#if diff === null}
  <p class="view-note">{t('files.diff.unknown')}</p>
{:else if diff !== undefined && diff.diff !== ''}
  <DiffView diff={diff.diff} {t} />
  {#if diff.shortened}
    <p class="view-note">{t('files.diff.shortened')}</p>
  {/if}
{:else if diff !== undefined}
  <p class="view-note">
    {t(
      !diff.compared ? 'files.diff.unknown' : written ? 'files.diff.committed' : 'files.diff.none',
    )}
  </p>
  {#if diff.edits.length > 0}
    <h3 class="title">{t('files.edits.title')}</h3>
    {#each diff.edits as edit (edit.toolId)}
      <div class="edit">
        <div class="head">
          {#if edit.atSeconds != null}
            <span class="time">{timeFormat.format(edit.atSeconds * 1000)}</span>
          {/if}
          <button type="button" class="view-button jump" onclick={() => onShowCommand(edit.toolId)}>
            {t('views.show_command')}
          </button>
        </div>
        <DiffView diff={edit.diff} {t} />
        {#if edit.shortened}
          <p class="view-note">{t('files.diff.shortened')}</p>
        {/if}
      </div>
    {/each}
  {/if}
{/if}

<style>
  .title {
    margin: 0;
    padding: 4px 14px 8px;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .edit {
    border-top: 1px solid var(--color-surface-line);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 14px;
  }

  .time {
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }
</style>
