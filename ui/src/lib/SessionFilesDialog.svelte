<script lang="ts">
  // The files of a session: on the left a tree from the project folder on, with what the session did to each and what
  // Git says, on the right how the picked file differs from the last commit. From here a
  // file can be looked at, opened in the editor, or put back to the last commit.
  import type { FileAction, GitState, SessionFile, TextKey } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { fileTree, type TreeRow } from './fileTree';
  import type { Translate } from './i18n';
  import type { SessionFilesState } from './sessionFiles.svelte';

  let {
    files,
    t,
    onOpenFile,
    onOpenInEditor,
  }: {
    files: SessionFilesState;
    t: Translate;
    /** Shows the file in Tower. `projectPath` is where relative paths start. */
    onOpenFile: (path: string, projectPath: string | null) => void;
    /** Opens the file in the user's editor. */
    onOpenInEditor: (path: string, projectPath: string | null) => void;
  } = $props();

  const ACTIONS: Record<FileAction, { text: TextKey; tone: 'seen' | 'made' | 'changed' | 'gone' }> =
    {
      read: { text: 'files.action.read', tone: 'seen' },
      created: { text: 'files.action.created', tone: 'made' },
      changed: { text: 'files.action.changed', tone: 'changed' },
      deleted: { text: 'files.action.deleted', tone: 'gone' },
    };

  const GIT_TEXTS: Record<GitState, TextKey> = {
    unchanged: 'files.git.unchanged',
    modified: 'files.git.modified',
    added: 'files.git.added',
    untracked: 'files.git.untracked',
    deleted: 'files.git.deleted',
    noRepository: 'files.git.no_repository',
  };

  const title = $derived(t('files.title', { title: files.title }));
  const selected = $derived(files.selected);

  let closeButton = $state<HTMLButtonElement>();

  $effect(() => closeButton?.focus());

  /** What Git says about the file; a file outside the project has no state. */
  function gitText(file: SessionFile): string {
    return file.git ? t(GIT_TEXTS[file.git]) : t('files.git.outside');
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

  /** The files as a tree from the project folder on. */
  const tree = $derived(fileTree(files.list, (file) => file.shownPath));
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

<svelte:window
  onkeydown={(event) => {
    // While the question is open, Escape answers it and leaves this dialog alone.
    if (event.key === 'Escape' && files.asking === null) files.close();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) files.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button
        type="button"
        class="close"
        bind:this={closeButton}
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => files.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    {#if files.loaded && files.list.length === 0}
      <p class="note">{t('files.empty')}</p>
    {:else}
      <div class="columns">
        <ul class="tree">
          {#if files.projectPath}
            <li class="branch root" title={files.projectPath}>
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
                    class="branch"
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
                    {row.name}
                  </button>
                </li>
              {:else}
                {@const file = row.file}
                <li style:--depth={row.depth + 1}>
                  <button
                    type="button"
                    class="file {file.git ?? 'outside'}"
                    title="{file.path} – {gitText(file)}"
                    aria-current={file.path === files.selectedPath}
                    onclick={() => void files.select(file.path)}
                  >
                    <span class="mark" aria-hidden="true"></span>
                    <span class="name">{row.name}</span>
                    <span class="spoken">{gitText(file)}</span>
                    {#if file.alsoChangedBy.length > 0}
                      <span
                        class="conflict"
                        title={t('files.conflict', { sessions: others(file) })}
                      >
                        <svg
                          aria-hidden="true"
                          width="12"
                          height="12"
                          viewBox="0 0 12 12"
                          fill="none"
                        >
                          <path
                            d="M6 1.5 11 10.5H1L6 1.5Z"
                            stroke="currentColor"
                            stroke-linejoin="round"
                          />
                          <path d="M6 5v2.5M6 9v.2" stroke="currentColor" stroke-linecap="round" />
                        </svg>
                        <span class="spoken">
                          {t('files.conflict', { sessions: others(file) })}
                        </span>
                      </span>
                    {/if}
                    <span class="facts">
                      {#each file.actions as action (action)}
                        <span class="action {ACTIONS[action].tone}">{t(ACTIONS[action].text)}</span>
                      {/each}
                    </span>
                  </button>
                </li>
              {/if}
            {/if}
          {/each}
        </ul>

        <div class="content">
          {#if selected}
            <div class="bar">
              <span class="shown" title={selected.path}>{selected.shownPath}</span>
              <button type="button" onclick={() => onOpenFile(selected.path, files.projectPath)}>
                {t('files.view')}
              </button>
              <button
                type="button"
                onclick={() => onOpenInEditor(selected.path, files.projectPath)}
              >
                {t('editor.open')}
              </button>
              {#if selected.discardable}
                <button
                  type="button"
                  class="discard"
                  disabled={files.atWork}
                  onclick={() => files.askDiscard(selected)}
                >
                  {t('files.discard.open')}
                </button>
              {/if}
            </div>
            {#if selected.discardable && files.atWork}
              <p class="hint">{t('files.discard.at_work')}</p>
            {:else if isNew(selected)}
              <p class="hint">{t('files.discard.new_file')}</p>
            {/if}

            <div class="diff">
              {#if files.diff === null}
                <p class="note">{t('files.diff.unknown')}</p>
              {:else if files.diff !== undefined && files.diff.diff === ''}
                <p class="note">{t('files.diff.none')}</p>
              {:else if files.diff !== undefined}
                <CodeBlock code={files.diff.diff} language="diff" {t} />
                {#if files.diff.shortened}
                  <p class="note">{t('files.diff.shortened')}</p>
                {/if}
              {/if}
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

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
    width: min(1600px, calc(100vw - 48px));
    height: min(720px, calc(100vh - 48px));
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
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
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  h2 {
    margin: 0;
    overflow: hidden;
    font-size: 16px;
    font-weight: 700;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .close:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .columns {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  ul {
    flex: 0 0 340px;
    margin: 0;
    padding: 8px;
    overflow-y: auto;
    list-style: none;
    border-right: 1px solid var(--color-surface-line);
  }

  .branch {
    display: flex;
    gap: 7px;
    align-items: center;
    padding-top: 7px;
    padding-bottom: 3px;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .branch svg {
    flex: none;
    margin-left: 6px;
    color: var(--color-brand-secondary-end);
  }

  .file {
    display: flex;
    flex-direction: column;
    gap: 5px;
    width: 100%;
    padding: 6px 10px;
    text-align: left;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
    transition:
      background 160ms ease,
      border-color 160ms ease;
  }

  .file:hover {
    background: var(--color-surface-hover);
  }

  .file[aria-current='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 16%, transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) 55%, transparent);
  }

  .path {
    font-family: var(--font-code);
    font-size: 12.5px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .folder {
    color: var(--color-text-faint);
  }

  .name {
    font-weight: 600;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    font-size: 11.5px;
  }

  .action {
    --tone: var(--color-brand-secondary-end);

    padding: 1px 8px;
    font-weight: 600;
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 14%, transparent);
    border-radius: 999px;
  }

  .action.seen {
    --tone: var(--color-text-muted);
  }

  .action.made {
    --tone: var(--color-feedback-success);
  }

  .action.gone {
    --tone: var(--color-feedback-error);
  }

  .git {
    margin-left: auto;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-text-faint);
  }

  .git.modified {
    color: var(--color-brand-secondary-end);
  }

  .git.added,
  .git.untracked {
    color: var(--color-feedback-success);
  }

  .git.deleted {
    color: var(--color-feedback-error);
  }

  .conflict {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: 11.5px;
    line-height: 1.35;
    color: var(--color-brand-highlight);
  }

  .conflict svg {
    flex: none;
    margin-top: 1px;
  }

  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  .shown {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 12.5px;
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bar button {
    flex: none;
    height: 28px;
    padding: 0 12px;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 6px;
    cursor: pointer;
  }

  .bar button:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .bar button.discard {
    color: var(--color-feedback-error);
    border-color: color-mix(in srgb, var(--color-feedback-error) 55%, transparent);
  }

  .bar button.discard:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-feedback-error) 18%, transparent);
    border-color: var(--color-feedback-error);
  }

  .bar button:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  .hint {
    margin: 0;
    padding: 8px 12px;
    font-size: 12px;
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .diff {
    flex: 1;
    min-height: 0;
    padding: 12px;
    overflow: auto;
  }

  .note {
    margin: 12px 16px;
    color: var(--color-text-muted);
  }

  .diff .note {
    margin: 4px;
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }

  /* The tree: one line per row, indented by depth, with a guide line per level. */
  ul.tree {
    flex: 0 0 380px;
    padding: 8px 6px;
  }

  .tree li {
    padding-left: calc(var(--depth, 0) * 16px);
    background: repeating-linear-gradient(
      to right,
      transparent 0 14px,
      var(--color-surface-line) 14px 15px,
      transparent 15px 16px
    );
    background-size: calc(var(--depth, 0) * 16px) 100%;
    background-repeat: no-repeat;
  }

  .tree .branch {
    display: flex;
    gap: 7px;
    align-items: center;
    width: 100%;
    height: 26px;
    padding: 0 8px;
    font-family: var(--font-code);
    font-size: 12.5px;
    color: var(--color-text-muted);
    text-align: left;
    background: none;
    border: 0;
    border-radius: 6px;
  }

  .tree button.branch {
    cursor: pointer;
  }

  .tree button.branch:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .tree .root {
    font-weight: 700;
    color: var(--color-text-strong);
  }

  .folder-icon {
    flex: none;
    color: var(--color-brand-secondary-end);
  }

  .chevron {
    flex: none;
    transition: transform 140ms ease;
  }

  .branch[aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }

  .tree .file {
    --state: var(--color-text-normal);

    flex-direction: row;
    gap: 8px;
    align-items: center;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
  }

  .tree .file.modified {
    --state: var(--color-feedback-info);
  }

  .tree .file.added,
  .tree .file.untracked {
    --state: var(--color-feedback-success);
  }

  .tree .file.deleted {
    --state: var(--color-feedback-error);
  }

  .tree .file.unchanged,
  .tree .file.outside,
  .tree .file.noRepository {
    --state: var(--color-text-muted);
  }

  /* The dot says what Git says: the colour of the name does too. */
  .mark {
    flex: none;
    width: 7px;
    height: 7px;
    margin-left: 15px;
    background: var(--state);
    border-radius: 50%;
  }

  .tree .file.unchanged .mark,
  .tree .file.outside .mark,
  .tree .file.noRepository .mark {
    background: none;
    border: 1px solid var(--color-text-faint);
  }

  .tree .name {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: 12.5px;
    font-weight: 500;
    color: var(--state);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree .file.deleted .name {
    text-decoration: line-through;
  }

  .tree .facts {
    flex: none;
    flex-wrap: nowrap;
    margin-left: auto;
    font-size: 10.5px;
  }

  .tree .conflict {
    display: grid;
    flex: none;
    place-items: center;
  }

  /* For screen readers and tests: what the colours and icons say. */
  .spoken {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
