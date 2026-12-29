<script lang="ts">
  // The file picked among all of the project (spec 0028, PI1 to PI4): what it holds, as the
  // viewer shows it, or how it differs from the last commit. Nothing can be discarded here.
  import type { Locale } from './bridge';
  import Button from './Button.svelte';
  import { diffLines } from './diffLines';
  import FileChange from './FileChange.svelte';
  import FileContent from './FileContent.svelte';
  import type { Translate } from './i18n';
  import { placeOfDiff, type LinePlace } from './linePlace';
  import Segments from './Segments.svelte';
  import type { SessionFilesState } from './sessionFiles.svelte';

  let {
    files,
    locale,
    t,
    onShowCommand,
    onOpenFile,
  }: {
    files: SessionFilesState;
    locale: Locale;
    t: Translate;
    /** Shows the tool call of an edit the session made. */
    onShowCommand: (toolId: string) => void;
    /** Opens the file, at the change that is looked at. `projectPath` is where relative paths
     *  start. */
    onOpenFile: (path: string, projectPath: string | null, place: LinePlace | null) => void;
  } = $props();

  const content = $derived(files.content);
  const path = $derived(files.selectedPath);
  /** The path from the project folder on, in two parts: its folders and the name. */
  const shown = $derived.by(() => {
    const inProject = path?.slice((files.projectPath?.length ?? 0) + 1) ?? '';
    const cut = inProject.lastIndexOf('/') + 1;

    return { folder: inProject.slice(0, cut), name: inProject.slice(cut) };
  });

  const asDiff = $derived(files.differs && files.showDiff);
  const lines = $derived(files.differs && files.diff ? diffLines(files.diff.diff) : null);
  const isMarkdown = $derived(
    content.view?.kind === 'text' && content.view.language === 'markdown' && !asDiff,
  );

  /** What is drawn anew for another file. The player of a folder's sounds stays: it plays on
   *  while the tree follows what is chosen in its list. */
  const drawnFor = $derived(
    content.view?.kind === 'audio' ? path?.slice(0, path.lastIndexOf('/') + 1) : path,
  );

  /** Another picture or sound of the folder is another file of the tree. */
  function showSibling(sibling: string) {
    void files.openInProject(sibling.slice((files.projectPath?.length ?? 0) + 1));
  }
</script>

{#if path === null}
  {#if files.tree.loaded}
    <p class="view-note">{t('files.pick')}</p>
  {/if}
{:else}
  <div class="view-bar bar">
    {#if content.origin && !asDiff}
      <Button onclick={() => content.close()}>
        {t('console.tool.back')}
      </Button>
    {/if}
    <span class="what" title={path}>{shown.folder}<strong>{shown.name}</strong></span>
    {#if lines}
      <span class="lines">
        {#if lines.added > 0}<span class="plus">+{lines.added}</span>{/if}
        {#if lines.removed > 0}<span class="minus">−{lines.removed}</span>{/if}
      </span>
    {/if}
    {#if isMarkdown}
      <Segments
        label={t('file.view_label')}
        options={[
          { value: 'document', label: t('file.preview') },
          { value: 'source', label: t('file.source') },
        ]}
        value={content.asSource ? 'source' : 'document'}
        onPick={(value) => (content.asSource = value === 'source')}
      />
    {/if}
    {#if files.differs}
      <Segments
        label={t('files.content_or_diff')}
        options={[
          { value: 'content', label: t('files.show_content') },
          { value: 'diff', label: t('files.show_diff') },
        ]}
        value={files.showDiff ? 'diff' : 'content'}
        onPick={(value) => (files.showDiff = value === 'diff')}
      />
    {/if}
    <Button
      onclick={() => onOpenFile(path, files.projectPath, asDiff ? placeOfDiff(files.diff) : null)}
    >
      {t('files.edit')}
    </Button>
  </div>
  {#if asDiff}
    <div class="view-scroll">
      <FileChange diff={files.diff} written={false} {locale} {t} {onShowCommand} />
    </div>
  {:else}
    {#key drawnFor}
      <FileContent file={content} {locale} {t} onShow={showSibling} />
    {/key}
  {/if}
{/if}

<style>
  /* With both choices the bar can be too narrow for one row: they go below the path then. */
  .bar {
    flex-wrap: wrap;
  }

  .bar .what {
    flex: 1 1 180px;
  }

  .bar :global(.segments) {
    flex: none;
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
</style>
