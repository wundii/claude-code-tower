<script lang="ts">
  // What a push would send, before it goes out (spec 0021, U1 to U3): where to, the commits at
  // the left and what the picked one holds at the right: its message and its files, and below
  // them, in a part of its own, how a picked file differs.
  import { tick } from 'svelte';
  import Button from './Button.svelte';
  import type { Bridge, CommitDetail, CommitFile, FileDiff, Locale, PushPreview } from './bridge';
  import DialogFrame from './DialogFrame.svelte';
  import { DialogSplit, keptDialogLayout } from './dialogLayout.svelte';
  import FileChange from './FileChange.svelte';
  import FileIcon from './FileIcon.svelte';
  import GitCommitFiles from './GitCommitFiles.svelte';
  import GitLineCounts from './GitLineCounts.svelte';
  import { GitLogWidths, PUSH_MAX, PUSH_MIN } from './gitLogWidths.svelte';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';
  import ListRow from './ListRow.svelte';
  import SelectMenu from './SelectMenu.svelte';
  import Splitter from './Splitter.svelte';

  let {
    preview,
    loadCommit,
    loadDiff = async () => null,
    widths = new GitLogWidths(),
    locale,
    t,
    onRemote,
    onPush,
    onClose,
  }: {
    preview: PushPreview;
    loadCommit: (id: string) => ReturnType<Bridge['gitCommit']>;
    /** How a file differs in a commit of the push. */
    loadDiff?: (id: string, file: CommitFile) => Promise<FileDiff | null>;
    /** Where the width of the commits is kept. */
    widths?: GitLogWidths;
    locale: Locale;
    t: Translate;
    /** The user wants the new branch on this remote. */
    onRemote: (remote: string) => void;
    onPush: () => void;
    onClose: () => void;
  } = $props();

  const title = $derived(t('git_log.remote.push_branch', { branch: preview.branch }));
  const target = $derived(`${preview.remote}/${preview.branch}`);
  const unnamed = $derived(preview.count - preview.commits.length);

  /** So many signs of a commit's id tell it apart. */
  const SHORT_ID = 7;

  /** The commit whose content stands at the right. The newest one at first. */
  let picked = $state<string | null>(null);
  let detail = $state.raw<CommitDetail | null>(null);
  /** The file whose diff is shown, and the diff once it is there. */
  let shown = $state.raw<{ file: CommitFile; diff: FileDiff | null; loaded: boolean } | null>(null);
  let cancelButton = $state<HTMLButtonElement>();
  let columns = $state<HTMLDivElement>();
  let side = $state<HTMLDivElement>();
  let commitPart = $state<HTMLElement>();

  /** How the commit and the picked file share the height of the right column. */
  const split = new DialogSplit('git-push', 0.45, keptDialogLayout());

  // The harmless answer has the focus.
  $effect(() => cancelButton?.focus());

  const chosen = $derived(picked ?? preview.commits[0]?.id ?? null);

  // Another commit: its content is loaded, and no file of the one before stays open.
  $effect(() => {
    const id = chosen;
    detail = null;
    shown = null;
    if (id === null) return;

    void loadCommit(id)
      .catch(() => null)
      .then((loaded) => {
        if (chosen === id) detail = loaded;
      });
  });

  const message = $derived.by(() => {
    const text = detail?.message.trim() ?? '';
    const end = text.indexOf('\n');

    return end < 0
      ? { subject: text, body: '' }
      : { subject: text.slice(0, end), body: text.slice(end).trim() };
  });

  /** All lines that came and went in the commit. */
  const lines = $derived(
    (detail?.files ?? []).reduce(
      (sum, file) => ({
        added: sum.added + (file.added ?? 0),
        removed: sum.removed + (file.removed ?? 0),
      }),
      { added: 0, removed: 0 },
    ),
  );

  async function show(file: CommitFile) {
    const id = chosen;
    if (id === null) return;
    if (shown?.file.path === file.path) {
      shown = null;
      return;
    }

    shown = { file, diff: null, loaded: false };
    // The part below takes room from the tree: the clicked row must not end up behind it.
    await tick();
    commitPart?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
    const diff = await loadDiff(id, file).catch(() => null);
    if (chosen === id && shown?.file.path === file.path) shown = { file, diff, loaded: true };
  }
</script>

<DialogFrame name="git-push" step="xxl" {title} {t} {onClose}>
  <div class="content" bind:this={columns}>
    <div class="commits" style:--commits-width="{widths.push.width}px">
      <p class="way">
        <code>{preview.branch}</code>
        <span aria-hidden="true">→</span>
        <code>{target}</code>
        {#if preview.remotes.length > 1}
          <SelectMenu
            label={t('git_log.remote.push_to')}
            options={preview.remotes.map((remote) => ({ value: remote, label: remote }))}
            value={preview.remote}
            onPick={onRemote}
          />
        {/if}
      </p>
      {#if preview.setsUpstream}
        <p class="hint">{t('git_log.remote.push_follows', { branch: preview.branch, target })}</p>
      {/if}
      {#if preview.behind}
        <p class="warning">{t('git_log.problem.behind', { target })}</p>
      {/if}

      {#if preview.count === 0}
        <p class="hint">{t('git_log.remote.push_none')}</p>
      {:else}
        <h3>{t('git_log.remote.push_commits', { count: `${preview.count}` })}</h3>
        <ul>
          {#each preview.commits as commit (commit.id)}
            <li>
              <ListRow
                size="two"
                current={chosen === commit.id}
                aria-current={chosen === commit.id}
                title={commit.subject}
                onclick={() => (picked = commit.id)}
              >
                <span class="lines">
                  <span class="subject">{commit.subject}</span>
                  <span class="facts">
                    <code>{commit.id.slice(0, SHORT_ID)}</code>
                    · {commit.author} ·
                    <time>{commitTime(commit.atSeconds, locale)}</time>
                  </span>
                </span>
              </ListRow>
            </li>
          {/each}
        </ul>
        {#if unnamed > 0}
          <p class="hint">{t('git_log.remote.push_more', { count: `${unnamed}` })}</p>
        {/if}
      {/if}
    </div>
    <div class="between">
      <Splitter
        width={widths.push.width}
        min={PUSH_MIN}
        max={PUSH_MAX}
        label={t('git_log.resize_detail')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(to) => widths.push.resize(to)}
      />
    </div>

    {#if detail}
      <div class="side" bind:this={side}>
        <section
          class="commit"
          style:flex={shown ? `0 0 ${split.share * 100}%` : null}
          aria-label={message.subject}
          bind:this={commitPart}
        >
          <h4>{message.subject}</h4>
          {#if message.body !== ''}<p class="body">{message.body}</p>{/if}
          <p class="facts">
            <code>{detail.id.slice(0, SHORT_ID)}</code>
            <span>{detail.author.name}</span>
            <time>{commitTime(detail.author.atSeconds, locale)}</time>
            <span>
              {detail.files.length === 0
                ? t('git_log.detail.no_files')
                : t('git_log.detail.files', { count: `${detail.files.length}` })}
            </span>
            <GitLineCounts file={{ path: '', state: 'modified', ...lines }} />
          </p>
          <GitCommitFiles
            files={detail.files}
            current={shown?.file.path ?? null}
            onPick={(file) => void show(file)}
            {t}
          />
        </section>
        {#if shown}
          <Splitter
            stacked
            width={split.share}
            min={DialogSplit.MIN}
            max={DialogSplit.MAX}
            label={t('dialog.split')}
            origin={() => side?.getBoundingClientRect().top ?? 0}
            unit={() => side?.getBoundingClientRect().height || 1}
            onResize={(share) => split.resize(share)}
            onReset={() => split.reset()}
          />
          <section class="file" aria-label={shown.file.path}>
            <header>
              <FileIcon name={shown.file.path.slice(shown.file.path.lastIndexOf('/') + 1)} />
              <span class="path" title={shown.file.path}>{shown.file.path}</span>
              <GitLineCounts file={shown.file} />
              <Button
                class="close"
                variant="quiet"
                size="sm"
                icon
                label={t('dialog.close')}
                onclick={() => (shown = null)}
              >
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
                </svg>
              </Button>
            </header>
            <!-- Another file starts at its top. -->
            {#key shown.file.path}
              <div class="change">
                {#if shown.loaded}
                  <FileChange
                    diff={shown.diff}
                    written={false}
                    split={false}
                    {locale}
                    {t}
                    onShowCommand={() => {}}
                  />
                {/if}
              </div>
            {/key}
          </section>
        {/if}
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <Button size="lg" bind:element={cancelButton} onclick={onClose}>
      {t('dialog.cancel')}
    </Button>
    <Button variant="primary" size="lg" disabled={preview.behind} onclick={onPush}>
      {t('git_log.remote.push_yes')}
    </Button>
  {/snippet}
</DialogFrame>

<style>
  /* Two columns: the commits at the left, what the picked one holds at the right. In a narrow
     dialog they stand below each other. */
  .content {
    display: flex;
    flex: 1;
    min-height: 0;
    container-type: inline-size;
  }

  .commits {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-10);
    width: var(--commits-width);
    min-height: 0;
    padding: var(--space-16) var(--space-8) var(--space-16) var(--space-20);
    overflow-y: auto;
  }

  /* The line between the columns: dragging it changes the width of the commits. */
  .between {
    flex: none;
    display: flex;
  }

  /* The commit, and below it the picked file. Each scrolls for itself. */
  .side {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .commit {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-10);
    min-width: 0;
    min-height: 0;
    padding: var(--space-16) var(--space-16) var(--space-16) var(--space-20);
    overflow-y: auto;
  }

  @container (width < 700px) {
    .content {
      flex-direction: column;
    }

    .commits {
      width: auto;
      max-height: 45%;
      border-bottom: 1px solid var(--color-surface-line);
    }

    .between {
      display: none;
    }
  }

  h3,
  h4,
  p {
    margin: 0;
  }

  h3 {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  h4 {
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-bold);
    line-height: 1.4;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    user-select: text;
  }

  .way {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-10);
    align-items: center;
  }

  code {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  .hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .warning {
    font-size: var(--font-size-md);
    color: var(--color-signal-your-turn);
  }

  ul {
    /* The rows reach to the edge of the column, their text stands in line with the rest. */
    margin: 0 0 0 calc(var(--space-8) * -1);
    padding: 0;
    list-style: none;
  }

  /* The row of a commit: its subject, and below it what tells it apart. */
  .lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
  }

  .lines > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .subject {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .lines .facts {
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .lines .facts code {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .body {
    max-width: 80ch;
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
    white-space: pre-wrap;
    user-select: text;
  }

  p.facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-12);
    align-items: baseline;
    padding-bottom: var(--space-10);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-surface-line);
  }

  p.facts code {
    color: var(--color-text-muted);
  }

  .file {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  header {
    display: flex;
    flex: none;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-6) var(--space-16) var(--space-6) var(--space-20);
    border-bottom: 1px solid var(--color-surface-line);
  }

  header :global(.close) {
    margin-left: auto;
  }

  .path {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .change {
    flex: 1;
    min-height: 0;
    overflow: auto;
    background: var(--color-editor-background);
  }
</style>
