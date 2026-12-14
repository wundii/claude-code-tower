<script lang="ts">
  // The files of a session as one of its views (spec 0019, D1 to D5): on the left a tree from
  // the project folder on, with what the session did to each file, on the right how the
  // picked file differs from the last commit, or what the session wrote to it (D7). From here a file can be looked at, opened in
  // the editor, or put back to the last commit.
  import type { FileAction, GitState, Locale, SessionFile, TextKey } from './bridge';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { diffLines } from './diffLines';
  import FileChange from './FileChange.svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { fileTree, type TreeRow } from './fileTree';
  import type { Translate } from './i18n';
  import PopupMenu from './PopupMenu.svelte';
  import type { SessionFilesState } from './sessionFiles.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    files,
    locale,
    t,
    onShowCommand,
    onOpenFile,
    onOpenInEditor,
    listWidth = new ViewListWidthState(),
  }: {
    files: SessionFilesState;
    locale: Locale;
    t: Translate;
    /** Shows the tool call of an edit the session made. */
    onShowCommand: (toolId: string) => void;
    /** Shows the file in Tower. `projectPath` is where relative paths start. */
    onOpenFile: (path: string, projectPath: string | null) => void;
    /** Opens the file in the user's editor. */
    onOpenInEditor: (path: string, projectPath: string | null) => void;
    /** How wide the list is; shared by the views of a session. */
    listWidth?: ViewListWidthState;
  } = $props();

  let columns = $state<HTMLDivElement>();

  type Tone = 'seen' | 'made' | 'changed' | 'gone' | 'other';

  const ACTIONS: Record<FileAction, { text: TextKey; tone: Tone; letter: string }> = {
    read: { text: 'files.action.read', tone: 'seen', letter: '·' },
    created: { text: 'files.action.created', tone: 'made', letter: 'N' },
    changed: { text: 'files.action.changed', tone: 'changed', letter: 'M' },
    deleted: { text: 'files.action.deleted', tone: 'gone', letter: 'D' },
  };

  /** A file Git names as changed without the session being known to have touched it (D9). */
  const OTHER = { text: 'files.action.other', tone: 'other', letter: '?' } as const;

  /** The action that says most about a file comes first: gone, made, changed, only read. */
  const WEIGHT: FileAction[] = ['deleted', 'created', 'changed', 'read'];

  const GIT_TEXTS: Record<GitState, TextKey> = {
    unchanged: 'files.git.unchanged',
    modified: 'files.git.modified',
    added: 'files.git.added',
    untracked: 'files.git.untracked',
    deleted: 'files.git.deleted',
    ignored: 'files.git.ignored',
    noRepository: 'files.git.no_repository',
  };

  type Filter = 'all' | 'uncommitted' | 'changed' | 'read' | 'git';

  const FILTERS: { filter: Filter; text: TextKey }[] = [
    { filter: 'all', text: 'files.filter.all' },
    { filter: 'uncommitted', text: 'files.filter.uncommitted' },
    { filter: 'changed', text: 'files.filter.changed' },
    { filter: 'read', text: 'files.filter.read' },
    { filter: 'git', text: 'files.filter.git' },
  ];

  let filter = $state<Filter>('all');

  const selected = $derived(files.selected);

  /** What the session did to the file that says most about it. */
  function mainAction(file: SessionFile): { text: TextKey; tone: Tone; letter: string } {
    if (byGitOnly(file)) return OTHER;

    return ACTIONS[WEIGHT.find((action) => file.actions.includes(action)) ?? 'read'];
  }

  /** The session is not known to have touched the file; only Git names it. */
  function byGitOnly(file: SessionFile): boolean {
    return file.actions.length === 0;
  }

  /** The session only read the file. */
  function onlyRead(file: SessionFile): boolean {
    return !byGitOnly(file) && file.actions.every((action) => action === 'read');
  }

  /** What Git says of a file that differs from the last commit and is not ignored. */
  const UNCOMMITTED: GitState[] = ['modified', 'added', 'untracked', 'deleted'];

  function passes(file: SessionFile, which: Filter): boolean {
    if (which === 'all') return true;
    if (which === 'git') return byGitOnly(file);
    if (which === 'uncommitted') return UNCOMMITTED.includes(file.git ?? 'unchanged');

    return !byGitOnly(file) && onlyRead(file) === (which === 'read');
  }

  function countOf(which: Filter): number {
    return files.shown.filter((file) => passes(file, which)).length;
  }

  /** What Git says about the file; a file outside the project has no state. */
  function gitText(file: SessionFile): string {
    return file.git ? t(GIT_TEXTS[file.git]) : t('files.git.outside');
  }

  /** What the session did to the file, in words. */
  function actionsText(file: SessionFile): string {
    if (byGitOnly(file)) return t(OTHER.text);

    return file.actions.map((action) => t(ACTIONS[action].text)).join(', ');
  }

  function isNew(file: SessionFile): boolean {
    return file.git === 'untracked' || file.git === 'added';
  }

  /** The names of the other sessions that wrote to the file. */
  function others(file: SessionFile): string {
    return file.alsoChangedBy.map((other) => other.title ?? t('sessions.untitled')).join(', ');
  }

  /** The folders the user closed, by their path in the tree. */
  let closed = new SvelteSet<string>();

  function toggle(path: string) {
    if (!closed.delete(path)) closed.add(path);
  }

  /** Whether the row lies in a folder that is closed. */
  function hidden(row: TreeRow<SessionFile>): boolean {
    const path = row.kind === 'folder' ? row.path.slice(0, -1) : row.file.shownPath;

    return [...closed].some((folder) => path.startsWith(folder) && path !== folder.slice(0, -1));
  }

  /** The files the filter lets through, as a tree from the project folder on. */
  const tree = $derived(
    fileTree(
      files.shown.filter((file) => passes(file, filter)),
      (file) => file.shownPath,
    ),
  );

  /** The shown path in two parts: its folders and the name of the file. */
  const shownParts = $derived.by(() => {
    const path = selected?.shownPath ?? '';
    const cut = path.lastIndexOf('/') + 1;

    return { folder: path.slice(0, cut), name: path.slice(cut) };
  });

  /** How many lines came and went, once the diff is there and can be counted. */
  const lines = $derived(files.diff ? diffLines(files.diff.diff) : null);
</script>

{#snippet folderIcon()}
  <svg
    class="folder-icon"
    aria-hidden="true"
    width="14"
    height="12"
    viewBox="0 0 14 12"
    fill="none"
  >
    <path
      d="M1 2.5a1 1 0 0 1 1-1h3l1.5 1.5H12a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1v-7.5Z"
      stroke="currentColor"
      stroke-width="1.2"
    />
  </svg>
{/snippet}

{#snippet warning()}
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
    <path d="M6 1.5 11 10.5H1L6 1.5Z" stroke="currentColor" stroke-linejoin="round" />
    <path d="M6 5v2.5M6 9v.2" stroke="currentColor" stroke-linecap="round" />
  </svg>
{/snippet}

<section class="view" aria-label={t('files.open')}>
  {#if files.loaded && files.list.length === 0}
    <p class="view-note">{t('files.empty')}</p>
  {:else}
    <div class="view-tools" role="group" aria-label={t('files.filter.label')}>
      {#each FILTERS as choice (choice.filter)}
        <button
          type="button"
          class="view-chip"
          aria-pressed={filter === choice.filter}
          onclick={() => (filter = choice.filter)}
        >
          {t(choice.text)}<span class="count">{countOf(choice.filter)}</span>
        </button>
      {/each}
      {#if files.ignoredCount > 0}
        <button
          type="button"
          class="view-chip ignored"
          aria-pressed={files.showIgnored}
          onclick={() => (files.showIgnored = !files.showIgnored)}
        >
          {t('files.filter.ignored')}<span class="count">{files.ignoredCount}</span>
        </button>
      {/if}
    </div>

    <div class="view-columns" bind:this={columns}>
      <ul class="view-list" style:width="{listWidth.width}px">
        {#if files.projectPath}
          <li class="view-row root" title={files.projectPath}>
            {@render folderIcon()}
            {files.projectPath.split('/').filter(Boolean).pop()}
          </li>
        {/if}
        {#each tree as row (row.kind === 'folder' ? `folder ${row.path}` : row.file.path)}
          {#if !hidden(row)}
            {#if row.kind === 'folder'}
              <li style:--depth={row.depth + 1}>
                <button
                  type="button"
                  class="view-row folder"
                  aria-expanded={!closed.has(row.path)}
                  onclick={() => toggle(row.path)}
                >
                  <svg
                    class="chevron"
                    aria-hidden="true"
                    width="8"
                    height="8"
                    viewBox="0 0 8 8"
                    fill="none"
                  >
                    <path d="M2 1l3.5 3L2 7" stroke="currentColor" stroke-width="1.4" />
                  </svg>
                  {@render folderIcon()}
                  <span class="grow">{row.name}</span>
                </button>
              </li>
            {:else}
              {@const file = row.file}
              {@const action = mainAction(file)}
              <li class="entry" style:--depth={row.depth + 1}>
                <button
                  type="button"
                  class="view-row file {action.tone}"
                  title="{file.path} – {actionsText(file)} – {gitText(file)}"
                  aria-current={file.path === files.selectedPath}
                  onclick={() => void files.select(file.path)}
                >
                  <span class="letter" aria-hidden="true">{action.letter}</span>
                  <span class="name grow">{row.name}</span>
                  <span class="view-spoken">{actionsText(file)}, {gitText(file)}</span>
                  {#if file.alsoChangedBy.length > 0}
                    <span class="conflict" title={t('files.conflict', { sessions: others(file) })}>
                      {@render warning()}
                      <span class="view-spoken">
                        {t('files.conflict', { sessions: others(file) })}
                      </span>
                    </span>
                  {/if}
                </button>
                <span class="more">
                  <PopupMenu
                    label={t('files.menu', { name: row.name })}
                    items={[
                      {
                        label: t('files.copy_path'),
                        run: () => void navigator.clipboard.writeText(file.path),
                      },
                    ]}
                  />
                </span>
              </li>
            {/if}
          {/if}
        {/each}
      </ul>

      <Splitter
        width={listWidth.width}
        min={VIEW_LIST_MIN}
        max={VIEW_LIST_MAX}
        label={t('views.resize')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(width) => listWidth.resize(width)}
      />

      <div class="view-detail">
        {#if selected}
          {@const action = mainAction(selected)}
          <div class="view-bar">
            <span class="what" title={selected.path}>
              {shownParts.folder}<strong>{shownParts.name}</strong>
            </span>
            {#each selected.actions as done (done)}
              <span class="view-pill {ACTIONS[done].tone}">{t(ACTIONS[done].text)}</span>
            {/each}
            {#if byGitOnly(selected)}
              <span class="view-pill other">{t(OTHER.text)}</span>
            {/if}
            {#if lines && action.tone !== 'seen'}
              <span class="lines">
                {#if lines.added > 0}<span class="plus">+{lines.added}</span>{/if}
                {#if lines.removed > 0}<span class="minus">−{lines.removed}</span>{/if}
              </span>
            {/if}
            <span class="spacer"></span>
            <button
              type="button"
              class="view-button"
              onclick={() => onOpenFile(selected.path, files.projectPath)}
            >
              {t('files.view')}
            </button>
            <button
              type="button"
              class="view-button"
              onclick={() => onOpenInEditor(selected.path, files.projectPath)}
            >
              {t('editor.open')}
            </button>
            {#if selected.discardable}
              <button
                type="button"
                class="view-button danger"
                disabled={files.atWork}
                onclick={() => files.askDiscard(selected)}
              >
                {t('files.discard.open')}
              </button>
            {/if}
          </div>
          {#if selected.alsoChangedBy.length > 0}
            <p class="notice">
              {@render warning()}
              {t('files.conflict', { sessions: others(selected) })}
            </p>
          {/if}
          {#if byGitOnly(selected)}
            <p class="hint">{t('files.other_hint')}</p>
          {:else if selected.discardable && files.atWork}
            <p class="hint">{t('files.discard.at_work')}</p>
          {:else if isNew(selected)}
            <p class="hint">{t('files.discard.new_file')}</p>
          {/if}

          <div class="view-scroll">
            <FileChange
              diff={files.diff}
              written={!onlyRead(selected)}
              {locale}
              {t}
              {onShowCommand}
            />
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

{#if files.asking !== null}
  <ConfirmDialog
    text={t('files.discard.confirm', { path: files.asking.shownPath })}
    confirmLabel={t('files.discard.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void files.confirmDiscard()}
    onCancel={() => files.cancelDiscard()}
  />
{/if}

<style>
  /* Stands apart from the three filters: it adds files instead of choosing among them. */
  .ignored {
    margin-left: auto;
  }

  li {
    padding-left: calc(var(--depth, 0) * 16px);
  }

  /* A file with its menu: the three dots show while the pointer or the focus is on the row,
     and while the menu is open. */
  .entry {
    display: flex;
    gap: 2px;
    align-items: center;
  }

  .entry .file {
    flex: 1;
    min-width: 0;
  }

  .more {
    flex: none;
    opacity: 0;
  }

  .entry:hover .more,
  .entry:focus-within .more,
  .more:has(:global([aria-expanded='true'])) {
    opacity: 1;
  }

  .root {
    font-weight: 600;
    color: var(--color-text-strong);
    cursor: default;
  }

  .root:hover {
    background: none;
  }

  .folder {
    color: var(--color-text-muted);
  }

  .folder-icon {
    flex: none;
    color: var(--color-signal-working);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform 120ms ease-out;
  }

  .folder[aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .seen {
    --tone: var(--color-text-faint);
  }

  .other {
    --tone: var(--color-text-muted);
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

  .letter {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    font-size: 10px;
    font-weight: 700;
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 15%, transparent);
    border-radius: 4px;
  }

  .file.gone .name {
    color: var(--color-feedback-error);
    text-decoration: line-through;
  }

  .file.seen .name {
    color: var(--color-text-muted);
  }

  .conflict {
    flex: none;
    display: grid;
    color: var(--color-signal-your-turn);
  }

  .lines {
    flex: none;
    display: flex;
    gap: 6px;
    font-family: var(--font-code);
    font-size: 11.5px;
  }

  .plus {
    color: var(--color-feedback-success);
  }

  .minus {
    color: var(--color-feedback-error);
  }

  .notice,
  .hint {
    flex: none;
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 10px 16px 0;
    padding: 7px 11px;
    font-size: 12.5px;
    border-radius: 8px;
  }

  .notice {
    color: var(--color-signal-your-turn);
    background: color-mix(in srgb, var(--color-signal-your-turn) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-signal-your-turn) 35%, transparent);
  }

  .hint {
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line);
  }

  /* The change below a notice or a hint keeps the same distance to it as the notice to the
     bar above. */
  .notice + .view-scroll,
  .hint + .view-scroll {
    margin-top: 10px;
  }
</style>
