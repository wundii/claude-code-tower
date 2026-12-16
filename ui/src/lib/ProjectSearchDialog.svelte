<script lang="ts">
  // The search in the project of a session (spec 0028, SD to SI): one field for the name of a
  // file or for a text in the files, the hits, and below them the file of the picked one. The
  // keyboard stays in the field: the arrows pick a hit, Enter opens it, Tab changes what is
  // searched for.
  import { onDestroy } from 'svelte';
  import type { GitState, Locale, TextPart } from './bridge';
  import FileContent from './FileContent.svelte';
  import type { Translate } from './i18n';
  import type { ProjectSearchState, SearchBy } from './projectSearch.svelte';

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

  let dialog = $state<HTMLDivElement>();
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLDivElement>();

  // The keyboard goes back to where it was.
  const before = document.activeElement;
  onDestroy(() => {
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  });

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

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      search.close();
      return;
    }

    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    if (onlyControl && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      typeAnew();
      return;
    }
    if (event.key === 'Tab') {
      onTab(event);
      return;
    }
    if (event.target !== field || event.isComposing) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      search.select(search.selected + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      search.openSelected();
    }
  }

  /** In the field Tab changes what is searched for; Shift+Tab goes to the buttons before it,
   *  and from the first of them back to the field. */
  function onTab(event: KeyboardEvent) {
    if (!event.shiftKey && event.target === field) {
      event.preventDefault();
      search.searchBy(byText ? 'name' : 'text');
      return;
    }

    const buttons = [...(dialog?.querySelectorAll<HTMLElement>('header button') ?? [])];
    const leaving = event.shiftKey
      ? event.target === buttons[0]
      : event.target === buttons[buttons.length - 1];
    if (leaving || !dialog?.contains(event.target as Node)) {
      event.preventDefault();
      field?.focus();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet marked(parts: TextPart[])}
  <!-- prettier-ignore -->
  {#each parts as part, index (index)}{#if part.found}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
{/snippet}

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) search.close();
  }}
>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label={t('search.project.title')}
    bind:this={dialog}
  >
    <header>
      <div class="tabs" role="group" aria-label={t('search.project.by')}>
        {#each TABS as tab (tab.by)}
          <button type="button" aria-pressed={search.by === tab.by} onclick={() => pickTab(tab.by)}>
            {t(tab.text)}
          </button>
        {/each}
      </div>
      {#if search.canIgnore}
        <button
          type="button"
          class="view-chip ignored"
          aria-pressed={search.withIgnored}
          onclick={() => void search.toggleIgnored()}
        >
          {t('files.filter.ignored')}
        </button>
      {/if}
      <button
        type="button"
        class="close"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => search.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    <div class="find">
      <input
        type="search"
        autocomplete="off"
        spellcheck="false"
        bind:this={field}
        value={search.text}
        placeholder={t(byText ? 'search.project.text_field' : 'search.project.name_field')}
        aria-label={t(byText ? 'search.project.text_field' : 'search.project.name_field')}
        oninput={(event) => search.type(event.currentTarget.value)}
      />
      <span class="count" role="status">{count}</span>
    </div>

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
            <span class="letter {sign?.tone ?? ''}" aria-hidden="true">{sign?.letter ?? ''}</span>
            <span class="name">{@render marked(hit.name)}</span>
            <span class="folder">{@render marked(hit.folder)}</span>
            {#if sign}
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

    <section class="preview" aria-label={t('search.project.preview')}>
      <div class="path">{shownPath}</div>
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

    <footer>
      <span><kbd>↑ ↓</kbd> {t('search.project.key_choose')}</span>
      <span><kbd>Enter</kbd> {t('search.project.key_open')}</span>
      <span><kbd>Tab</kbd> {t('search.project.key_tabs')}</span>
      <span><kbd>Esc</kbd> {t('search.project.key_close')}</span>
    </footer>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    width: min(960px, calc(100vw - 48px));
    height: min(760px, calc(100vh - 48px));
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px color-mix(in srgb, var(--color-surface-ink) 85%, transparent),
      0 0 30px color-mix(in srgb, var(--color-brand-secondary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  header {
    flex: none;
    display: flex;
    gap: 12px;
    align-items: center;
    height: 46px;
    padding: 0 12px 0 16px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .tabs {
    display: flex;
    gap: 22px;
    align-self: stretch;
  }

  .tabs button {
    padding: 0 2px;
    font: inherit;
    font-size: 13.5px;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    cursor: pointer;
  }

  .tabs button:hover {
    color: var(--color-text-strong);
  }

  .tabs button[aria-pressed='true'] {
    font-weight: 600;
    color: var(--color-text-strong);
    border-color: var(--color-brand-primary);
  }

  .ignored {
    margin-left: auto;
  }

  .close {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
  }

  .tabs + .close {
    margin-left: auto;
  }

  .close:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .find {
    flex: none;
    padding: 12px 16px 6px;
  }

  input {
    width: 100%;
    height: 36px;
    padding: 0 12px;
    font: inherit;
    font-size: 13.5px;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
    outline: none;
  }

  input:focus-visible {
    border-color: var(--color-brand-secondary);
  }

  .count {
    display: block;
    min-height: 18px;
    margin-top: 6px;
    font-size: 11.5px;
    color: var(--color-text-faint);
  }

  .list {
    flex: 1 1 0;
    min-height: 0;
    padding: 0 12px 8px;
    overflow-y: auto;
    transition: opacity 160ms ease;
  }

  /* The hits of the text before, while those of the new text are on their way. */
  .list.stale {
    opacity: 0.55;
  }

  .note {
    margin: 8px 4px;
    font-size: 12.5px;
    color: var(--color-text-muted);
  }

  .hit {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 27px;
    padding: 0 8px;
    font-family: var(--font-code);
    font-size: 12.5px;
    color: var(--color-text-normal);
    text-align: left;
    font-variant-ligatures: none;
    white-space: pre;
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
    cursor: pointer;
  }

  .hit:hover {
    background: var(--color-surface-hover);
  }

  .hit[aria-current='true'] {
    background: color-mix(in srgb, var(--color-brand-secondary) 22%, transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) 70%, transparent);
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
    overflow: hidden;
    font-size: 11.5px;
    color: var(--color-text-faint);
    text-overflow: ellipsis;
  }

  .where {
    flex: none;
    max-width: 40%;
  }

  .letter {
    flex: none;
    width: 16px;
    height: 16px;
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    color: var(--tone);
    text-align: center;
    border-radius: 4px;
  }

  .made,
  .changed {
    background: color-mix(in srgb, var(--tone) 15%, transparent);
  }

  .made {
    --tone: var(--color-feedback-success);
  }

  .changed {
    --tone: var(--color-signal-working);
  }

  mark {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-highlight) 38%, transparent);
    border-radius: 2px;
  }

  .preview {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-top: 1px solid var(--color-surface-line-strong);
  }

  .path {
    flex: none;
    min-height: 32px;
    padding: 0 16px;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 12px;
    line-height: 32px;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  footer {
    flex: none;
    display: flex;
    gap: 18px;
    padding: 7px 16px;
    font-size: 12px;
    color: var(--color-text-faint);
    border-top: 1px solid var(--color-surface-line);
  }

  kbd {
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-text-muted);
  }
</style>
