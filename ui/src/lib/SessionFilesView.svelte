<script lang="ts">
  // The files of a session as one of its views (spec 0019, D1 to D5): on the left a tree from
  // the project folder on, with what the session did to each file, on the right how the
  // picked file differs from the last commit or from where the branch began (D12), or what the
  // session wrote to it (D7). From here a file can be looked at or put back to the last
  // commit. One more filter lists all files of the project with what they hold (spec 0028).
  import { tick } from 'svelte';
  import type { FileAction, GitState, Locale, SessionFile, TextKey } from './bridge';
  import Badge, { type BadgeTone } from './Badge.svelte';
  import ListRow from './ListRow.svelte';
  import Button from './Button.svelte';
  import FilterRail from './FilterRail.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { diffLines } from './diffLines';
  import FileChange from './FileChange.svelte';
  import FileContent from './FileContent.svelte';
  import { fileTree, type TreeRow } from './fileTree';
  import type { Translate } from './i18n';
  import { fileMenuItems } from './fileMenu';
  import PopupMenu from './PopupMenu.svelte';
  import ProjectFileDetail from './ProjectFileDetail.svelte';
  import type { ProjectRow } from './projectTree.svelte';
  import {
    byGitOnly,
    onlyRead,
    type FileFilter,
    type SessionFilesState,
  } from './sessionFiles.svelte';
  import FileIcon from './FileIcon.svelte';
  import { placeOfDiff, type LinePlace } from './linePlace';
  import Segments from './Segments.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    files,
    locale,
    t,
    onShowCommand,
    onOpenFile,
    onSearch,
    listWidth = new ViewListWidthState(),
  }: {
    files: SessionFilesState;
    locale: Locale;
    t: Translate;
    /** Shows the tool call of an edit the session made. */
    onShowCommand: (toolId: string) => void;
    /** Opens the file, at the change that is looked at. `projectPath` is where relative paths
     *  start. */
    onOpenFile: (path: string, projectPath: string | null, place: LinePlace | null) => void;
    /** Opens the search in the project. */
    onSearch: () => void;
    /** How wide the list is; shared by the views of a session. */
    listWidth?: ViewListWidthState;
  } = $props();

  let columns = $state<HTMLDivElement>();

  type Tone = 'seen' | 'made' | 'changed' | 'gone';

  const ACTIONS: Record<FileAction, { text: TextKey; tone: Tone }> = {
    read: { text: 'files.action.read', tone: 'seen' },
    created: { text: 'files.action.created', tone: 'made' },
    changed: { text: 'files.action.changed', tone: 'changed' },
    deleted: { text: 'files.action.deleted', tone: 'gone' },
  };

  const LETTERS: Record<Tone, string> = { seen: '·', made: 'N', changed: 'M', gone: 'D' };

  /** The colour of a mark: what was only read has none. */
  const BADGE_TONES: Record<Tone, BadgeTone | undefined> = {
    seen: undefined,
    made: 'success',
    changed: 'info',
    gone: 'danger',
  };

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

  const GIT_TONES: Partial<Record<GitState, Tone>> = {
    modified: 'changed',
    added: 'made',
    untracked: 'made',
    deleted: 'gone',
  };

  const FILTERS: { filter: FileFilter; text: TextKey }[] = [
    { filter: 'branch', text: 'files.filter.branch' },
    { filter: 'uncommitted', text: 'files.filter.uncommitted' },
    { filter: 'changed', text: 'files.filter.changed' },
    { filter: 'read', text: 'files.filter.read' },
    { filter: 'project', text: 'files.filter.project' },
  ];

  const filters = $derived(
    FILTERS.filter(({ filter }) => filter !== 'branch' || files.branchStart !== null),
  );

  /** All files of the project are listed, not only those of the session. */
  const ofProject = $derived(files.filter === 'project');

  const selected = $derived(ofProject ? null : files.selected);
  /** A file that is gone has nothing to show but how it was. */
  const canHold = $derived(selected !== null && toneOf(selected) !== 'gone');
  const asContent = $derived(canHold && files.showContent);
  const isMarkdown = $derived(
    asContent && files.content.view?.kind === 'text' && files.content.view.language === 'markdown',
  );

  /** What happened to the file in the sense of the filter: what Git says, or what the session
   *  did that says most about it. */
  function toneOf(file: SessionFile): Tone {
    if (files.filter === 'branch') return GIT_TONES[file.branch ?? 'unchanged'] ?? 'seen';
    if (files.filter === 'uncommitted') return GIT_TONES[file.git ?? 'unchanged'] ?? 'seen';

    return ACTIONS[WEIGHT.find((action) => file.actions.includes(action)) ?? 'read'].tone;
  }

  /** What Git says about the file, since the start of the branch if that is what is listed. A
   *  file outside the project has no state. */
  function gitText(file: SessionFile): string {
    const state = files.filter === 'branch' ? file.branch : file.git;

    return state ? t(GIT_TEXTS[state]) : t('files.git.outside');
  }

  /** What the session did to the file, in words. */
  function actionsText(file: SessionFile): string {
    if (byGitOnly(file)) return t('files.action.other');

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
  // A new list on each change: a `SvelteSet` that is run through stopped telling about
  // changes after a few clicks in Tower's window, and the tree no longer opened or closed.
  let closed = $state.raw<string[]>([]);

  function toggle(path: string) {
    closed = closed.includes(path) ? closed.filter((folder) => folder !== path) : [...closed, path];
  }

  /** Whether the row lies in a folder that is closed. */
  function hidden(row: TreeRow<SessionFile>): boolean {
    const path = row.kind === 'folder' ? row.path.slice(0, -1) : row.file.shownPath;

    return closed.some((folder) => path.startsWith(folder) && path !== folder.slice(0, -1));
  }

  /** A row of the tree, whichever files are listed. */
  type Row = { key: string; name: string; depth: number } & (
    | { kind: 'folder'; open: boolean; toggle: () => void }
    | { kind: 'link' }
    | {
        kind: 'file';
        /** The whole path. */
        path: string;
        /** `null` for a file nothing is to be said about. */
        tone: Tone | null;
        /** What happened to the file, in words. */
        facts: string[];
        /** The names of other sessions that wrote to it. */
        others: string;
        pick: () => void;
      }
  );

  function sessionRow(row: TreeRow<SessionFile>): Row {
    const { name, depth } = row;
    if (row.kind === 'folder') {
      const { path } = row;
      const open = !closed.includes(path);

      return {
        kind: 'folder',
        key: `folder ${path}`,
        name,
        depth,
        open,
        toggle: () => toggle(path),
      };
    }

    const { file } = row;
    return {
      kind: 'file',
      key: file.path,
      name,
      depth,
      path: file.path,
      tone: toneOf(file),
      facts: [actionsText(file), gitText(file)],
      others: others(file),
      pick: () => void files.pick(file.path),
    };
  }

  function projectRow({ entry, depth }: ProjectRow): Row {
    const { name, path, kind, git } = entry;
    if (kind === 'linkedFolder') return { kind: 'link', key: `link ${path}`, name, depth };
    if (kind === 'folder') {
      const open = files.tree.isOpen(path);
      const toggle = () => void files.toggleFolder(path);

      return { kind: 'folder', key: `folder ${path}`, name, depth, open, toggle };
    }

    const tone = GIT_TONES[git] ?? null;
    return {
      kind: 'file',
      key: path,
      name,
      depth,
      path: `${files.projectPath}/${path}`,
      tone,
      facts: tone === null ? [] : [t(GIT_TEXTS[git])],
      others: '',
      pick: () => void files.pickInProject(path),
    };
  }

  /** The files the filter lets through, as a tree from the project folder on. */
  const rows = $derived(
    ofProject
      ? files.tree.rows.map(projectRow)
      : fileTree(files.listed, (file) => file.shownPath)
          .filter((row) => !hidden(row))
          .map(sessionRow),
  );
  /** Arrow up or down on the marked file marks the file above or below it in the tree. */
  async function onListKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (!(event.target instanceof Element) || !event.target.closest('[aria-current="true"]'))
      return;
    const fileRows = rows.filter((row) => row.kind === 'file');
    const at = fileRows.findIndex((row) => row.path === files.selectedPath);
    event.preventDefault();
    const next = fileRows[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (at < 0 || !next) return;
    next.pick();
    await tick();
    list?.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }

  const listLoaded = $derived(ofProject ? files.tree.loaded : files.loaded);

  let list = $state<HTMLUListElement>();
  /** The file that was brought into sight last. */
  let inSight: string | null = null;

  // A file that is shown from elsewhere comes into sight in the tree, once its row is there.
  // Not with `scrollIntoView`: it would scroll the place this view slides into, too.
  $effect(() => {
    const path = files.selectedPath;
    void rows;
    if (!list || path === inSight) return;

    const row = list.querySelector('[aria-current="true"]');
    if (path !== null && row === null) return;

    inSight = path;
    if (row === null) return;
    const room = list.getBoundingClientRect();
    const place = row.getBoundingClientRect();
    if (place.top < room.top || place.bottom > room.bottom) {
      list.scrollTop += place.top - room.top - room.height / 3;
    }
  });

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
  <div class="view-tools" role="group" aria-label={t('files.filter.label')}>
    <FilterRail>
      {#each filters as choice (choice.filter)}
        <Button
          filter
          size="sm"
          pressed={files.filter === choice.filter}
          count={choice.filter === 'project' ? undefined : files.countOf(choice.filter)}
          onclick={() => void files.choose(choice.filter)}
        >
          {t(choice.text, { name: files.branchStart ?? '' })}
        </Button>
      {/each}
    </FilterRail>
    {#if ofProject ? files.tree.inRepository : files.ignoredCount > 0}
      <Button
        class="ignored"
        toggle
        size="sm"
        pressed={files.showIgnored}
        count={ofProject ? undefined : files.ignoredCount}
        onclick={() => void files.toggleIgnored()}
      >
        {t('files.filter.ignored')}
      </Button>
    {/if}
    <Button
      class="reload"
      variant="quiet"
      size="sm"
      icon
      label={t('files.reload')}
      onclick={() => void files.refresh()}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
        <path
          d="M11.6 7a4.6 4.6 0 1 1-1.4-3.3M11.6 1.8v2.6H9"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </Button>
  </div>

  <div class="view-columns" bind:this={columns}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul
      class="view-list"
      style:width="{listWidth.width}px"
      bind:this={list}
      onkeydown={(event) => void onListKeydown(event)}
    >
      {#if files.projectPath}
        <ListRow
          tag="li"
          still
          code
          class={['root', { head: ofProject }]}
          title={files.projectPath}
        >
          {@render folderIcon()}
          <span class="grow">{files.projectPath.split('/').filter(Boolean).pop()}</span>
          {#if ofProject}
            <button type="button" class="view-button search" onclick={onSearch}>
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                <path
                  d="M6 1.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4ZM9.2 9.2l3.3 3.3"
                  stroke="currentColor"
                  stroke-width="1.4"
                />
              </svg>
              {t('files.search')}
              <kbd>{t('files.search_key')}</kbd>
            </button>
          {/if}
        </ListRow>
      {/if}
      {#each rows as row (row.key)}
        {#if row.kind === 'folder'}
          <li>
            <ListRow
              code
              depth={row.depth + 1}
              class="folder"
              aria-expanded={row.open}
              onclick={row.toggle}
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
            </ListRow>
          </li>
        {:else if row.kind === 'link'}
          <li>
            <ListRow
              tag="span"
              still
              code
              depth={row.depth + 1}
              class="folder link"
              title={t('files.linked_folder')}
            >
              <span class="chevron-room"></span>
              {@render folderIcon()}
              <span class="grow">{row.name}</span>
              <span aria-hidden="true">↗</span>
              <span class="view-spoken">{t('files.linked_folder')}</span>
            </ListRow>
          </li>
        {:else}
          <ListRow
            tag="li"
            code
            depth={row.depth + 1}
            current={row.path === files.selectedPath}
            class="entry"
          >
            <button
              type="button"
              class="file {row.tone ?? 'plain'}"
              title={[row.path, ...row.facts].join(' – ')}
              aria-current={row.path === files.selectedPath}
              onclick={row.pick}
            >
              <FileIcon name={row.name} />
              <span class="name grow">{row.name}</span>
              <span class="view-spoken">{row.facts.join(', ')}</span>
              {#if row.others !== ''}
                <span class="conflict" title={t('files.conflict', { sessions: row.others })}>
                  {@render warning()}
                  <span class="view-spoken">
                    {t('files.conflict', { sessions: row.others })}
                  </span>
                </span>
              {/if}
            </button>
            <!-- The mark and the menu share the end of the row: the menu takes the mark's place
                 while the pointer or the focus is on the row. -->
            <span class="end">
              {#if row.tone !== null}
                <Badge class="letter" letter tone={BADGE_TONES[row.tone]} aria-hidden="true">
                  {LETTERS[row.tone]}
                </Badge>
              {/if}
              <span class="more">
                <PopupMenu
                  label={t('files.menu', { name: row.name })}
                  items={fileMenuItems(row.path, t)}
                />
              </span>
            </span>
          </ListRow>
        {/if}
      {/each}
      {#if listLoaded && rows.length === 0}
        <li class="view-note">{t('files.filter.none')}</li>
      {/if}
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
      {#if ofProject}
        <ProjectFileDetail {files} {locale} {t} {onShowCommand} {onOpenFile} />
      {:else if selected}
        <div class="view-bar bar">
          <span class="what" title={selected.path}>
            {shownParts.folder}<strong>{shownParts.name}</strong>
          </span>
          {#each selected.actions as done (done)}
            <Badge tone={BADGE_TONES[ACTIONS[done].tone]}>{t(ACTIONS[done].text)}</Badge>
          {/each}
          {#if byGitOnly(selected)}
            <Badge>{t('files.action.other')}</Badge>
          {/if}
          {#if lines && toneOf(selected) !== 'seen'}
            <span class="lines">
              {#if lines.added > 0}<span class="plus">+{lines.added}</span>{/if}
              {#if lines.removed > 0}<span class="minus">−{lines.removed}</span>{/if}
            </span>
          {/if}
          <span class="spacer"></span>
          {#if isMarkdown}
            <Segments
              label={t('file.view_label')}
              options={[
                { value: 'document', label: t('file.preview') },
                { value: 'source', label: t('file.source') },
              ]}
              value={files.content.asSource ? 'source' : 'document'}
              onPick={(value) => (files.content.asSource = value === 'source')}
            />
          {/if}
          {#if canHold}
            <Segments
              label={t('files.content_or_diff')}
              options={[
                { value: 'content', label: t('files.show_content') },
                { value: 'diff', label: t('files.show_diff') },
              ]}
              value={files.showContent ? 'content' : 'diff'}
              onPick={(value) => void files.toggleContent(value === 'content')}
            />
          {/if}
          <Button
            onclick={() =>
              onOpenFile(
                selected.path,
                files.projectPath,
                asContent ? null : placeOfDiff(files.diff),
              )}
          >
            {t('files.edit')}
          </Button>
          {#if selected.discardable && !files.sinceBranch}
            <Button
              variant="danger"
              disabled={files.atWork}
              onclick={() => files.askDiscard(selected)}
            >
              {t('files.discard.open')}
            </Button>
          {/if}
        </div>
        {#if selected.alsoChangedBy.length > 0}
          <p class="notice">
            {@render warning()}
            {t('files.conflict', { sessions: others(selected) })}
          </p>
        {/if}
        {#if files.sinceBranch}
          <!-- What to know about discarding and about the last commit does not matter here. -->
        {:else if byGitOnly(selected)}
          <p class="hint">{t('files.other_hint')}</p>
        {:else if selected.discardable && files.atWork}
          <p class="hint">{t('files.discard.at_work')}</p>
        {:else if isNew(selected)}
          <p class="hint">{t('files.discard.new_file')}</p>
        {/if}

        {#if asContent}
          {#key selected.path}
            <FileContent
              file={files.content}
              {locale}
              {t}
              onShow={(sibling) => void files.content.open(sibling, files.projectPath)}
            />
          {/key}
        {:else}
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
      {/if}
    </div>
  </div>
</section>

{#if files.asking !== null}
  <ConfirmDialog
    topic={t('dialog.sure')}
    text={t('files.discard.confirm', { path: files.asking.shownPath })}
    confirmLabel={t('files.discard.yes')}
    cancelLabel={t('dialog.cancel')}
    onConfirm={() => void files.confirmDiscard()}
    onCancel={() => files.cancelDiscard()}
  />
{/if}

<style>
  /* With both choices the bar can be too narrow for one row: they go below the path then. */
  .bar {
    flex-wrap: wrap;
  }

  /* Stands apart from the three filters: it adds files instead of choosing among them. */
  .view-tools :global(.ignored) {
    margin-left: auto;
  }

  /* The button that reads again stands at the right end, behind the switch if there is one. */
  .view-tools :global(.reload) {
    margin-left: auto;
  }

  .view-tools :global(.ignored + .reload) {
    margin-left: 0;
  }

  /* A file with its menu: the three dots show while the pointer or the focus is on the row,
     and while the menu is open. The name is the button; the row around it shows what is picked. */
  .view-list :global(.entry) {
    gap: var(--space-2);
  }

  .file {
    flex: 1;
    align-self: stretch;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-width: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .file:focus-visible {
    outline: none;
    box-shadow: var(--ring) var(--color-brand-primary);
  }

  .end {
    flex: none;
    display: grid;
    place-items: center;
  }

  .end > :global(*) {
    grid-area: 1 / 1;
  }

  .more {
    opacity: 0;
  }

  :global(.entry:hover) .more,
  :global(.entry:focus-within) .more,
  .more:has(:global([aria-expanded='true'])) {
    opacity: 1;
  }

  .view-list :global(.entry:hover .letter),
  .view-list :global(.entry:focus-within .letter),
  .end:has(:global([aria-expanded='true'])) :global(.letter) {
    opacity: 0;
  }

  .view-list :global(.root) {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    cursor: default;
  }

  /* Stays in sight with the button of the search while the tree scrolls below it. */
  .view-list :global(.root.head) {
    position: sticky;
    top: -10px;
    z-index: 1;
    margin-top: -10px;
    padding-block: var(--space-8);
    background: var(--color-surface-ink);
  }

  .search {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    font-family: var(--font-text);
    font-weight: var(--font-weight-normal);
  }

  kbd {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .view-list :global(.folder) {
    color: var(--color-text-muted);
  }

  .chevron-room {
    flex: none;
    width: 8px;
  }

  .folder-icon {
    flex: none;
    color: var(--color-signal-working);
  }

  .chevron {
    flex: none;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  :global(.folder[aria-expanded='true']) .chevron {
    transform: rotate(90deg);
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

  .file.gone .name {
    color: var(--color-feedback-error);
    text-decoration: line-through;
  }

  .file.seen .name {
    color: var(--color-text-muted);
  }

  /* The name says in its colour what the mark at the end of the row says. */
  .file.made .name,
  .file.changed .name {
    color: var(--tone);
  }

  .conflict {
    flex: none;
    display: grid;
    color: var(--color-signal-your-turn);
  }

  .lines {
    flex: none;
    display: flex;
    gap: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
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
    gap: var(--space-8);
    align-items: center;
    margin: var(--space-10) var(--space-16) 0;
    padding: var(--space-8) var(--space-12);
    font-size: var(--font-size-sm);
    border-radius: var(--radius-lg);
  }

  .notice {
    color: var(--color-signal-your-turn);
    background: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-hover), transparent);
    border: 1px solid
      color-mix(in srgb, var(--color-signal-your-turn) var(--tint-selected), transparent);
  }

  .hint {
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line);
  }

  /* What comes below a notice or a hint (the change, the content or its search bar) keeps the
     same distance to it as the notice to the bar above. */
  .notice + :global(*),
  .hint + :global(*) {
    margin-top: var(--space-10);
  }
</style>
