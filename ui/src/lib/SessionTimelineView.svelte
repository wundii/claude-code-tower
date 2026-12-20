<script lang="ts">
  // The timeline of a session as one of its views (spec 0019, T1 to T5): on the left what the
  // session changed, the oldest at the top, on the right the picked change: how the file
  // differs now, or the command that made the change.
  import type { Locale, TextKey, TimelineEntry, ToolCall } from './bridge';
  import FileChange from './FileChange.svelte';
  import type { Translate } from './i18n';
  import type { SessionFilesState } from './sessionFiles.svelte';
  import type { SessionsState } from './sessions.svelte';
  import type { TimelineState } from './timeline.svelte';
  import { countsOf, fits, passes, TIMELINE_FILTERS, type TimelineFilter } from './timelineFilter';
  import { isFileChange, pathInProject, TIMELINE_KINDS } from './timelineKinds';
  import ToolCallFlow from './ToolCallFlow.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    timeline,
    files,
    sessions,
    locale,
    t,
    onShowCommand,
    onShowFile,
    listWidth = new ViewListWidthState(),
  }: {
    /** The changes of the shown session. */
    timeline: TimelineState;
    /** The files of the shown session: where the diff of a changed file comes from. */
    files: SessionFilesState;
    sessions: SessionsState;
    locale: Locale;
    t: Translate;
    /** Shows the command that made a change, in the view of the commands. */
    onShowCommand: (toolId: string) => void;
    /** Shows a file of the session in the view of the files. */
    onShowFile: (path: string) => void;
    /** How wide the list is; shared by the views of a session. */
    listWidth?: ViewListWidthState;
  } = $props();

  let columns = $state<HTMLDivElement>();

  const FILTER_TEXTS: Record<TimelineFilter, TextKey> = {
    all: 'timeline.filter.all',
    files: 'timeline.filter.files',
    branches: 'timeline.filter.branches',
    commits: 'timeline.filter.commits',
    stashes: 'timeline.filter.stashes',
    questions: 'timeline.filter.questions',
    failed: 'timeline.filter.failed',
  };

  let query = $state('');
  let filter = $state<TimelineFilter>('all');
  /** The change the user picked. Without one, the newest shown change is picked. */
  let pickedByUser = $state.raw<TimelineEntry | null>(null);

  const counts = $derived(countsOf(timeline.entries));
  const shown = $derived(
    timeline.entries.filter(
      (entry) =>
        passes(entry, filter) && fits(entry, query, t(TIMELINE_KINDS[entry.event.kind].text)),
    ),
  );
  const picked = $derived(
    pickedByUser !== null && shown.includes(pickedByUser) ? pickedByUser : (shown.at(-1) ?? null),
  );

  const dayFormat = $derived(
    new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
  );
  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  /** The changes, a group per day. A change without a time stays with the one before it. */
  const days = $derived.by(() => {
    const groups: { day: string; entries: TimelineEntry[] }[] = [];
    for (const entry of shown) {
      const seconds = entry.event.atSeconds;
      const last = groups.at(-1);
      const day = seconds != null ? dayFormat.format(new Date(seconds * 1000)) : (last?.day ?? '');
      if (last && last.day === day) last.entries.push(entry);
      else groups.push({ day, entries: [entry] });
    }

    return groups;
  });

  let list = $state<HTMLDivElement>();

  // The newest changes are at the bottom: that is where the list starts.
  $effect(() => {
    void shown.length;
    if (timeline.loaded && list) list.scrollTop = list.scrollHeight;
  });

  /** A file's path in two parts: the folder, shown from the project on, and the name. */
  function pathParts(entry: TimelineEntry): { folder: string; name: string } {
    if (!isFileChange(entry.event.kind)) return { folder: '', name: entry.event.subject };

    const inProject = pathInProject(entry.event.subject, entry.projectPath);
    const cut = inProject.lastIndexOf('/') + 1;

    return { folder: inProject.slice(0, cut), name: inProject.slice(cut) };
  }

  /** The file of the session the picked change is about, if it is one and did happen. */
  const pickedFile = $derived.by(() => {
    if (picked === null || picked.event.failed || !isFileChange(picked.event.kind)) return null;

    const shownPath = pathInProject(picked.event.subject, picked.projectPath);

    return (
      files.list.find(
        (file) => file.path === picked.event.subject || file.shownPath === shownPath,
      ) ?? null
    );
  });
  const pickedFilePath = $derived(pickedFile?.path ?? null);

  // The diff of the picked file is the one the view of the files shows, too.
  $effect(() => {
    // A comparison with the start of the branch is left over from the view of the files.
    if (pickedFilePath !== null && (files.selectedPath !== pickedFilePath || files.sinceBranch)) {
      void files.select(pickedFilePath);
    }
  });

  /** The command that made the picked change, read when there is no file to show. */
  let call = $state<ToolCall | null>(null);
  /** `false` while the command is on its way. */
  let callLoaded = $state(false);
  const callId = $derived(picked !== null && pickedFilePath === null ? picked.event.toolId : null);

  $effect(() => {
    const id = callId;
    call = null;
    callLoaded = false;
    if (id === null) return;

    void sessions.loadToolCall(id).then((found) => {
      // The user may have picked another change in the meantime.
      if (callId !== id) return;

      call = found;
      callLoaded = true;
    });
  });
</script>

<section class="view" aria-label={t('timeline.open')}>
  {#if timeline.loaded && timeline.entries.length === 0}
    <p class="view-note">{t('timeline.empty')}</p>
  {:else}
    <div class="view-tools">
      <input
        type="search"
        bind:value={query}
        placeholder={t('timeline.search')}
        aria-label={t('timeline.search')}
      />
      <div class="filters" role="group" aria-label={t('timeline.filter_label')}>
        {#each TIMELINE_FILTERS as kind (kind)}
          {#if kind === 'all' || counts[kind] > 0}
            <button
              type="button"
              class="view-chip"
              aria-pressed={filter === kind}
              onclick={() => (filter = kind)}
            >
              {t(FILTER_TEXTS[kind])}<span class="count">{counts[kind]}</span>
            </button>
          {/if}
        {/each}
      </div>
      <span class="view-count" role="status">
        {t('timeline.count', { shown: `${shown.length}`, total: `${counts.all}` })}
      </span>
    </div>

    <div class="view-columns" bind:this={columns}>
      <div class="view-list" style:width="{listWidth.width}px" bind:this={list}>
        {#if timeline.loaded && shown.length === 0}
          <p class="view-note">{t('timeline.no_match')}</p>
        {/if}
        {#each days as group (group.day)}
          {#if group.day !== ''}
            <h3>{group.day}</h3>
          {/if}
          <ol>
            {#each group.entries as entry, position (position)}
              {@const kind = TIMELINE_KINDS[entry.event.kind]}
              {@const parts = pathParts(entry)}
              <li>
                <button
                  type="button"
                  class="view-row {kind.tone}"
                  class:failed={entry.event.failed}
                  title={entry.event.subject}
                  aria-current={entry === picked}
                  onclick={() => (pickedByUser = entry)}
                >
                  <time>
                    {entry.event.atSeconds != null
                      ? timeFormat.format(entry.event.atSeconds * 1000)
                      : ''}
                  </time>
                  <span class="view-pill">{t(kind.text)}</span>
                  <span class="grow subject">
                    <span class="folder">{parts.folder}</span>{parts.name}
                  </span>
                  {#if entry.event.failed}
                    <span class="view-failed">{t('console.tool.failed')}</span>
                  {/if}
                </button>
              </li>
            {/each}
          </ol>
        {/each}
      </div>

      <Splitter
        width={listWidth.width}
        min={VIEW_LIST_MIN}
        max={VIEW_LIST_MAX}
        label={t('views.resize')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(width) => listWidth.resize(width)}
      />

      <div class="view-detail">
        {#if picked}
          {@const kind = TIMELINE_KINDS[picked.event.kind]}
          {@const parts = pathParts(picked)}
          <div class="view-bar {kind.tone}">
            <span class="view-pill">{t(kind.text)}</span>
            <span class="what" title={picked.event.subject}>
              {parts.folder}<strong>{parts.name}</strong>
            </span>
            {#if picked.event.failed}
              <span class="view-failed">{t('console.tool.failed')}</span>
            {/if}
            <span class="spacer"></span>
            {#if pickedFile}
              <button
                type="button"
                class="view-button jump"
                onclick={() => onShowFile(pickedFile.path)}
              >
                {t('views.show_in_files')}
              </button>
            {/if}
            <button
              type="button"
              class="view-button jump"
              onclick={() => onShowCommand(picked.event.toolId)}
            >
              {t('views.show_command')}
            </button>
          </div>

          <div class="view-scroll">
            {#if pickedFile}
              {#if files.selectedPath === pickedFile.path}
                <FileChange diff={files.diff} written {locale} {t} {onShowCommand} />
              {/if}
            {:else if call}
              {#key call.id}
                <div class="flow">
                  <ToolCallFlow
                    {call}
                    outcome={call.failed ? 'failed' : 'succeeded'}
                    {locale}
                    {t}
                  />
                </div>
              {/key}
            {:else if callLoaded}
              <p class="view-note">{t('console.tool.unknown')}</p>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  input {
    flex: 1 1 180px;
    max-width: 320px;
    padding: var(--space-4) var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input:focus {
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
  }

  h3 {
    margin: var(--space-4) var(--space-8) var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  ol {
    margin: 0 0 var(--space-8);
    padding: 0;
    list-style: none;
  }

  time {
    flex: none;
    width: 56px;
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .made {
    --tone: var(--color-feedback-success);
  }

  .changed {
    --tone: var(--color-signal-working);
  }

  .gone {
    --tone: var(--color-feedback-error);
  }

  .sent {
    --tone: var(--color-signal-your-turn);
  }

  .asked {
    --tone: var(--color-brand-secondary);
  }

  .folder {
    color: var(--color-text-faint);
  }

  .failed .subject {
    color: var(--color-text-muted);
    text-decoration: line-through;
  }

  .flow {
    padding: var(--space-16) var(--space-16) var(--space-24);
  }
</style>
