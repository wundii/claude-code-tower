<script lang="ts">
  // What happened to a file of a session (spec 0019, D7): how it differs from the last
  // commit, or, if nothing differs any more or Git cannot compare the file, what the session
  // itself wrote to it, edit by edit. The files view and the timeline both show it.
  import type { FileDiff, Locale, TextKey } from './bridge';
  import DiffView from './DiffView.svelte';
  import type { Translate } from './i18n';

  let {
    diff,
    written,
    locale,
    t,
    onShowCommand,
    split = false,
  }: {
    /** `undefined` while on its way, `null` if the session is gone. */
    diff: FileDiff | null | undefined;
    /** The session wrote to the file, so "no difference" needs an explanation. */
    written: boolean;
    locale: Locale;
    t: Translate;
    /** Shows the tool call of an edit. */
    onShowCommand: (toolId: string) => void;
    /** Shows the old and the new state side by side. */
    split?: boolean;
  } = $props();

  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

  /**
   * Why there is no diff to show: the file is gone, Git cannot compare it, or nothing
   * differs.
   */
  function noDiffText(of: FileDiff): TextKey {
    if (!of.compared) return of.missing ? 'file.missing' : 'files.diff.unknown';
    return written ? 'files.diff.committed' : 'files.diff.none';
  }
</script>

<div class="change">
  {#if diff?.image != null}
    <!-- A picture is shown as it is now; if there is no diff, the note why stands above. -->
    {#if diff.diff === ''}
      <p class="view-note">{t(noDiffText(diff))}</p>
    {/if}
    <div class="picture"><img src={diff.image} alt={t('files.picture')} /></div>
  {:else if diff === null}
    <p class="view-note">{t('files.diff.unknown')}</p>
  {:else if diff !== undefined && diff.diff !== ''}
    <DiffView diff={diff.diff} language={diff.language} {split} {t} />
    {#if diff.shortened}
      <p class="view-note">{t('files.diff.shortened')}</p>
    {/if}
  {:else if diff !== undefined}
    <p class="view-note">{t(noDiffText(diff))}</p>
    {#if diff.edits.length > 0}
      <h3 class="title">{t('files.edits.title')}</h3>
      {#each diff.edits as edit (edit.toolId)}
        <div class="edit">
          <div class="head">
            {#if edit.atSeconds != null}
              <span class="time">{timeFormat.format(edit.atSeconds * 1000)}</span>
            {/if}
            <button
              type="button"
              class="view-button jump"
              onclick={() => onShowCommand(edit.toolId)}
            >
              {t('views.show_command')}
            </button>
          </div>
          <DiffView diff={edit.diff} language={diff.language} {split} {t} />
          {#if edit.shortened}
            <p class="view-note">{t('files.diff.shortened')}</p>
          {/if}
        </div>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .picture {
    display: grid;
    place-items: center;
    padding: var(--space-20);
  }

  img {
    max-width: 100%;
    max-height: 70vh;
    object-fit: contain;
  }

  .title {
    margin: 0;
    padding: var(--space-4) var(--space-16) var(--space-8);
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .edit {
    border-top: 1px solid var(--color-surface-line);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-6) var(--space-16);
  }

  .time {
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }
</style>
