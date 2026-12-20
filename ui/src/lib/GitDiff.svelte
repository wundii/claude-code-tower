<script lang="ts">
  // How a file differs in what is picked in the history, over the whole log (spec 0021, C3),
  // with the other files on the left. The change stands line below line or side by side.
  import type { CommitFile, Locale } from './bridge';
  import FileChange from './FileChange.svelte';
  import GitCommitFiles from './GitCommitFiles.svelte';
  import GitLineCounts from './GitLineCounts.svelte';
  import type { OpenDiff } from './gitLog.svelte';
  import { FILES_MAX, FILES_MIN, type GitLogWidths } from './gitLogWidths.svelte';
  import type { Translate } from './i18n';
  import type { KeptSwitch } from './keptSwitch.svelte';
  import Splitter from './Splitter.svelte';

  let {
    open,
    files,
    widths,
    split,
    locale,
    t,
    onPick,
    onOpenFile,
    onClose,
  }: {
    open: OpenDiff;
    files: CommitFile[];
    widths: GitLogWidths;
    /** On while the old and the new state stand side by side. */
    split: KeptSwitch;
    locale: Locale;
    t: Translate;
    onPick: (file: CommitFile) => void;
    /** Shows the file as it is today. */
    onOpenFile: (file: CommitFile) => void;
    onClose: () => void;
  } = $props();

  const cut = $derived(open.file.path.lastIndexOf('/') + 1);

  let columns = $state<HTMLDivElement>();
  let backButton = $state<HTMLButtonElement>();

  // The focus goes back to where it was, e.g. the file in the details.
  const before = document.activeElement;
  $effect(() => {
    // See FileViewer: the browser must not scroll to what still slides in.
    backButton?.focus({ preventScroll: true });

    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  });
</script>

<section class="diff" aria-label={t('file.open', { path: open.file.path })}>
  <header>
    <button type="button" class="view-button" bind:this={backButton} onclick={onClose}>
      {t('console.tool.back')}
    </button>
    <span class="path" title={open.file.path}>
      {open.file.path.slice(0, cut)}<strong>{open.file.path.slice(cut)}</strong>
    </span>
    <GitLineCounts file={open.file} />
    <span class="spacer"></span>
    <div class="ways" role="group" aria-label={t('git_log.diff.label')}>
      <button
        type="button"
        aria-pressed={!split.on}
        onclick={() => {
          if (split.on) split.toggle();
        }}
      >
        {t('git_log.diff.lines')}
      </button>
      <button
        type="button"
        aria-pressed={split.on}
        onclick={() => {
          if (!split.on) split.toggle();
        }}
      >
        {t('git_log.diff.split')}
      </button>
    </div>
    {#if open.diff && !open.diff.missing}
      <button type="button" class="view-button" onclick={() => onOpenFile(open.file)}>
        {t('files.view')}
      </button>
    {/if}
  </header>
  <div class="view-columns" bind:this={columns}>
    <div class="files" style:width="{widths.files.width}px">
      <GitCommitFiles {files} current={open.file.path} {onPick} {t} />
    </div>
    <Splitter
      width={widths.files.width}
      min={FILES_MIN}
      max={FILES_MAX}
      label={t('git_log.resize_files')}
      origin={() => columns?.getBoundingClientRect().left ?? 0}
      onResize={(to) => widths.files.resize(to)}
    />
    <!-- Another file starts at its top. -->
    {#key open.file.path}
      <div class="change">
        <FileChange
          diff={open.diff}
          written={false}
          split={split.on}
          {locale}
          {t}
          onShowCommand={() => {}}
        />
      </div>
    {/key}
  </div>
</section>

<style>
  .diff {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    background: var(--color-surface-ink);
  }

  header {
    flex: none;
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-16);
    background: var(--color-surface-panel);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .path {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .path strong {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .spacer {
    flex: 1;
  }

  .ways {
    flex: none;
    display: flex;
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .ways button {
    padding: var(--space-4) var(--space-12);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .ways button:hover {
    color: var(--color-text-strong);
  }

  .ways button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .files {
    flex: none;
    padding: var(--space-10) var(--space-8);
    overflow-y: auto;
  }

  .change {
    flex: 1;
    min-width: 0;
    overflow: auto;
    background: var(--color-editor-background);
  }
</style>
