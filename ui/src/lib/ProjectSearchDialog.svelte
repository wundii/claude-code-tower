<script lang="ts">
  // The search in the project of a session (spec 0028, SD to SI): one field for the name of a
  // file or for a text in the files, the hits, and below or beside them the file of the picked
  // one. The keyboard stays in the field: the arrows pick a hit, Enter opens it, Tab changes
  // what is searched for.
  import type { GitState, Locale, TextPart } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
  import { DialogSplit, keptDialogLayout } from './dialogLayout.svelte';
  import FileContent from './FileContent.svelte';
  import FileIcon from './FileIcon.svelte';
  import type { Translate } from './i18n';
  import { KeptSwitch } from './keptSwitch.svelte';
  import type { ProjectSearchState, SearchBy } from './projectSearch.svelte';
  import SplitPane from './SplitPane.svelte';

  let { search, locale, t }: { search: ProjectSearchState; locale: Locale; t: Translate } =
    $props();

  const TABS = [
    { by: 'name', text: 'search.project.by_name' },
    { by: 'text', text: 'search.project.by_text' },
  ] as const;

  const LETTERS: Partial<Record<GitState, { letter: string; tone: string }>> = {
    modified: { letter: 'M', tone: 'changed' },
    added: { letter: 'N', tone: 'made' },
    untracked: { letter: 'N', tone: 'made' },
  };

  let field = $state<HTMLInputElement>();
  let list = $state<HTMLDivElement>();

  const kept = keptDialogLayout();
  /** Whether the preview stands to the right of the hits instead of below them. */
  const beside = new KeptSwitch('project-search-preview-right', false, kept);
  const splits = {
    below: new DialogSplit('project-search-below', 0.42, kept),
    right: new DialogSplit('project-search-right', 0.42, kept),
  };

  function typeAnew() {
    field?.focus();
    field?.select();
  }

  $effect(typeAnew);

  $effect(() => {
    void search.hits;
    list?.querySelectorAll('.hit')[search.selected]?.scrollIntoView?.({ block: 'nearest' });
  });

  const byText = $derived(search.by === 'text');
  const typed = $derived(search.text.trim() !== '');
  const tooShort = $derived(byText && (search.lines === null || search.lines.tooShort));
  /** Only a search in the files takes long enough to speak of it. */
  const waiting = $derived(byText && search.searching);

  const count = $derived.by(() => {
    if (waiting) return t('search.all.searching');
    if (search.failed || search.hits.length === 0) return '';
    if (!byText) {
      if (!typed) return t('search.project.touched');
      if (search.hits.length === 1) return t('search.project.one_file');
      return t('search.project.files', { count: `${search.hits.length}` });
    }

    const hits = `${search.hits.length}`;
    if (search.lines?.files !== 1) {
      return t('search.project.hits', { hits, files: `${search.lines?.files ?? 0}` });
    }
    return hits === '1'
      ? t('search.project.one_hit')
      : t('search.project.hits_in_one_file', { hits });
  });

  /** What is said instead of hits, if anything. */
  const note = $derived.by(() => {
    if (search.failed) return t('search.all.error');
    if (search.hits.length > 0) return null;
    if (tooShort) return t('search.project.hint');
    if (search.searching) return null;

    return byText || typed ? t('search.all.no_match') : t('files.empty');
  });

  const without = $derived(
    note !== null &&
      !search.failed &&
      !tooShort &&
      (byText || typed) &&
      search.canIgnore &&
      !search.withIgnored,
  );

  const more = $derived(byText ? search.lines?.more : search.files?.more);

  /** The path of the file in the preview, from the project folder on. */
  const shownPath = $derived(search.hits[search.selected]?.path ?? '');

  function nameOf(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
  }

  function pickTab(by: SearchBy) {
    search.searchBy(by);
    field?.focus();
  }

  function toggleBeside() {
    beside.toggle();
    field?.focus();
  }

  function onShortcut(event: KeyboardEvent) {
    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    if (!onlyControl || event.key.toLowerCase() !== 'f') return;

    event.preventDefault();
    typeAnew();
  }

  function onFieldKeydown(event: KeyboardEvent) {
    if (event.isComposing) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      search.select(search.selected + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      search.openSelected();
    } else if (event.key === 'Tab' && !event.shiftKey) {
      // Shift+Tab leads to the other controls of the dialog.
      event.preventDefault();
      search.searchBy(byText ? 'name' : 'text');
    }
  }
</script>

<svelte:window onkeydown={onShortcut} />

{#snippet marked(parts: TextPart[])}
  <!-- prettier-ignore -->
  {#each parts as part, index (index)}{#if part.found}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
{/snippet}

<DialogFrame
  name="project-search"
  step="l"
  title={t('search.project.title')}
  {t}
  onClose={() => search.close()}
>
  {#snippet head()}
    <div class="tabs" role="group" aria-label={t('search.project.by')}>
      {#each TABS as tab (tab.by)}
        <button type="button" aria-pressed={search.by === tab.by} onclick={() => pickTab(tab.by)}>
          {t(tab.text)}
        </button>
      {/each}
    </div>
    <span class="spacer"></span>
    {#if search.canIgnore}
      <button
        type="button"
        class="view-chip"
        aria-pressed={search.withIgnored}
        onclick={() => void search.toggleIgnored()}
      >
        {t('files.filter.ignored')}
      </button>
    {/if}
    <button
      type="button"
      class="place"
      title={t('search.project.beside')}
      aria-label={t('search.project.beside')}
      aria-pressed={beside.on}
      onclick={toggleBeside}
    >
      <svg aria-hidden="true" width="16" height="14" viewBox="0 0 16 14" fill="none">
        <rect x="1" y="1" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.4" />
        <path d={beside.on ? 'M8.5 1v12' : 'M1 7h14'} stroke="currentColor" stroke-width="1.4" />
      </svg>
    </button>
  {/snippet}

  <div class="dialog-find">
    <input
      type="search"
      autocomplete="off"
      spellcheck="false"
      bind:this={field}
      value={search.text}
      placeholder={t(byText ? 'search.project.text_field' : 'search.project.name_field')}
      aria-label={t(byText ? 'search.project.text_field' : 'search.project.name_field')}
      onkeydown={onFieldKeydown}
      oninput={(event) => search.type(event.currentTarget.value)}
    />
    <span class="count" role="status">{count}</span>
  </div>

  <SplitPane
    split={beside.on ? splits.right : splits.below}
    stacked={!beside.on}
    label={t('dialog.split')}
  >
    {#snippet first()}
      <div class="list" class:stale={waiting} bind:this={list}>
        {#if note !== null}
          <p class="note">{note}</p>
          {#if without}
            <p class="note">{t('search.project.without_ignored')}</p>
          {/if}
        {:else if byText}
          {#each search.lines?.lines ?? [] as hit, index (`${hit.path}:${hit.line}`)}
            <button
              type="button"
              class="hit"
              tabindex="-1"
              title={hit.path}
              aria-current={index === search.selected}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => search.select(index)}
              ondblclick={() => search.openSelected()}
            >
              <span class="text">{@render marked(hit.text)}</span>
              <span class="where">{nameOf(hit.path)}:{hit.line}</span>
            </button>
          {/each}
        {:else}
          {#each search.files?.files ?? [] as hit, index (hit.path)}
            {@const sign = LETTERS[hit.git]}
            <button
              type="button"
              class="hit"
              tabindex="-1"
              title={hit.path}
              aria-current={index === search.selected}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => search.select(index)}
              ondblclick={() => search.openSelected()}
            >
              <FileIcon name={nameOf(hit.path)} />
              <span class="name {sign?.tone ?? ''}">{@render marked(hit.name)}</span>
              <span class="folder">{@render marked(hit.folder)}</span>
              {#if sign}
                <span class="letter {sign.tone}" aria-hidden="true">{sign.letter}</span>
                <span class="view-spoken">
                  {t(hit.git === 'modified' ? 'files.git.modified' : 'files.git.added')}
                </span>
              {/if}
            </button>
          {/each}
        {/if}
        {#if more}
          <p class="note">
            {t(byText ? 'search.project.more_hits' : 'search.project.more_files')}
          </p>
        {/if}
      </div>
    {/snippet}
    {#snippet second()}
      <section class="preview" aria-label={t('search.project.preview')}>
        <div class="path">
          {#if shownPath !== ''}<FileIcon name={nameOf(shownPath)} />{/if}
          <span>{shownPath}</span>
        </div>
        <FileContent
          file={search.preview}
          {locale}
          {t}
          asSource
          above={0.5}
          found={byText ? search.text : ''}
          onShow={(picture) => void search.preview.open(picture, search.preview.projectPath)}
        />
      </section>
    {/snippet}
  </SplitPane>

  {#snippet hints()}
    <span><kbd>↑ ↓</kbd> {t('search.project.key_choose')}</span>
    <span><kbd>Enter</kbd> {t('search.project.key_open')}</span>
    <span><kbd>Tab</kbd> {t('search.project.key_tabs')}</span>
    <span><kbd>Esc</kbd> {t('search.project.key_close')}</span>
  {/snippet}
</DialogFrame>

<style>
  .tabs {
    display: flex;
    gap: var(--space-4);
  }

  .tabs button {
    height: 28px;
    padding: 0 var(--space-12);
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .tabs button:hover {
    color: var(--color-text-strong);
  }

  .tabs button[aria-pressed='true'] {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
  }

  .spacer {
    flex: 1;
  }

  .place {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    cursor: pointer;
  }

  .place:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .count {
    flex: none;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .list {
    flex: 1 1 0;
    min-height: 0;
    padding: var(--space-8) var(--space-12) var(--space-8) var(--space-12);
    overflow-y: auto;
    transition: opacity var(--motion-fast) var(--ease);
  }

  /* The hits of the text before, while those of the new text are on their way. */
  .list.stale {
    opacity: var(--opacity-muted);
  }

  .note {
    margin: var(--space-8) var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .hit {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    width: 100%;
    min-height: 27px;
    padding: 0 var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    text-align: left;
    font-variant-ligatures: none;
    white-space: pre;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .hit:hover {
    background: var(--color-surface-hover);
  }

  .hit[aria-current='true'] {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
  }

  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .name {
    flex: none;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .folder,
  .where {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .where {
    flex: none;
    max-width: 40%;
  }

  .letter {
    flex: none;
    margin-left: auto;
    width: 16px;
    height: 16px;
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
    line-height: 16px;
    color: var(--tone);
    text-align: center;
    border-radius: var(--radius-sm);
  }

  .letter.made,
  .letter.changed {
    background: color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
  }

  /* The name says in its colour what the mark at the end of the row says. */
  .name.made,
  .name.changed {
    color: var(--tone);
  }

  .made {
    --tone: var(--color-feedback-success);
  }

  .changed {
    --tone: var(--color-signal-working);
  }

  mark {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-highlight) var(--tint-line), transparent);
    border-radius: var(--radius-xs);
  }

  .preview {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .path {
    flex: none;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 32px;
    padding: 0 var(--space-16);
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    line-height: 32px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .path span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
