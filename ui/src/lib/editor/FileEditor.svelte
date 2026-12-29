<script lang="ts">
  // The editor over the conversation, the files of a session or the Git log (spec 0045): a file with its text to type in, opened from
  // a diff at the lines Claude changed. Nobody has to think of saving (spec 0044); the foot
  // says how the file stands, and a bar under the head asks if something is to be decided.
  import { untrack } from 'svelte';
  import AnswerText from '../AnswerText.svelte';
  import Badge from '../Badge.svelte';
  import { provideImages, type LoadImage } from '../markdownImages';
  import Button from '../Button.svelte';
  import CodeBlock from '../CodeBlock.svelte';
  import FileSearchBar from '../FileSearchBar.svelte';
  import { splitFrontMatter } from '../frontMatter';
  import type { TextKey } from '../bridge';
  import type { Translate } from '../i18n';
  import JumpTargets from '../JumpTargets.svelte';
  import MarkedScrollbar, { type ScrollMark } from '../MarkedScrollbar.svelte';
  import Segments from '../Segments.svelte';
  import ConflictBar from './ConflictBar.svelte';
  import RenameDialog from './RenameDialog.svelte';
  import type { EditorOrigin, FileEditorState } from './fileEditor.svelte';

  let {
    editor,
    active = true,
    needsYou = false,
    canTellClaude = false,
    loadImage,
    t,
  }: {
    editor: FileEditorState;
    /** Nothing lies over the editor: the keys of the window are its own. */
    active?: boolean;
    /** Claude waits for an answer in the conversation, which is out of sight. */
    needsYou?: boolean;
    /** There is a session whose message can take a passage of the file. */
    canTellClaude?: boolean;
    /** Loads a picture a Markdown file at this path names. */
    loadImage: (source: string, document: string) => ReturnType<LoadImage>;
    t: Translate;
  } = $props();

  const BACK_TO: Record<EditorOrigin, TextKey> = {
    conversation: 'views.conversation',
    files: 'files.open',
    gitLog: 'git_log.title',
  };

  provideImages((source) => loadImage(source, editor.path));

  const { search } = $derived(editor);
  // While the editor slides out, the file it showed stays in its head.
  let path = $state(untrack(() => editor.path));
  $effect.pre(() => {
    if (editor.path !== '') path = editor.path;
  });
  const name = $derived(path.split('/').pop() ?? path);
  const folder = $derived.by(() => {
    const whole = path.slice(0, path.length - name.length);
    const root = editor.projectPath === null ? null : `${editor.projectPath}/`;
    return root !== null && whole.startsWith(root) ? whole.slice(root.length) : whole;
  });
  const document = $derived(editor.document === null ? null : splitFrontMatter(editor.document));

  const COPIED_MS = 1500;
  let copied = $state(false);

  async function copy() {
    await navigator.clipboard.writeText(editor.buffer?.text ?? '');
    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }

  const status = $derived.by((): { text: string; tone: '' | 'wait' | 'bad' } => {
    const { status } = editor;
    const plain: Partial<Record<typeof status.kind, TextKey>> = {
      saved: 'editor.status.saved',
      unsaved: 'editor.status.unsaved',
    };
    switch (status.kind) {
      case 'claudeWrites':
        return { text: t('editor.status.claude'), tone: 'wait' };
      case 'conflict':
        return { text: t('editor.status.conflict'), tone: 'wait' };
      case 'gone':
        return { text: t('editor.status.gone'), tone: 'bad' };
      case 'notSaved':
        return {
          text:
            status.reason.kind === 'writeFailed'
              ? t('editor.status.failed', { reason: status.reason.reason })
              : t('editor.status.locked'),
          tone: 'bad',
        };
      default:
        return { text: t(plain[status.kind] ?? 'editor.status.saved'), tone: '' };
    }
  });
  const errors = $derived(editor.problems.filter(({ kind }) => kind === 'error').length);
  const warnings = $derived(editor.problems.filter(({ kind }) => kind === 'warning').length);

  function toClaude() {
    if (canTellClaude) editor.giveToClaude();
  }

  /** What the user typed will not get into the file by itself. */
  const stuck = $derived(editor.status.kind === 'conflict' || editor.status.kind === 'notSaved');

  /** Puts the text into the window; it is the same one each time it is shown. */
  function put(place: HTMLElement) {
    const { buffer } = editor;
    if (!buffer) return;
    place.append(buffer.dom);
    buffer.measure();
    // Moving the cursor reads what the editor knows of the text. If that counted here, each
    // change would put the text in anew, and with it take away all cursors but one.
    untrack(() => {
      buffer.goTo(editor.cursor);
      buffer.focus();
    });
  }

  // A new text to search for is looked up at once; a step only shows another hit.
  $effect(() => {
    const query = search.shown ? search.query : '';
    void editor.buffer;
    untrack(() => editor.find(query));
  });
  $effect(() => {
    const { position } = search;
    untrack(() => {
      if (search.shown && search.total > 0) editor.buffer?.showHit(position);
    });
  });
  // The keyboard goes back from the search to the text.
  let searched = false;
  $effect(() => {
    if (searched && !search.shown) untrack(() => editor.buffer)?.focus();
    searched = search.shown;
  });

  function onWindowKey(event: KeyboardEvent) {
    if (!active || window.document.querySelector('[aria-modal="true"]') !== null) return;

    const control = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
    const withShift = event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
    const act = control
      ? { f: openSearch, s: () => void editor.save() }[event.key.toLowerCase()]
      : event.altKey && !event.shiftKey
        ? {
            ArrowLeft: () => void editor.goBack(),
            ArrowRight: () => void editor.goForward(),
          }[event.key]
        : plain && event.key === 'F7'
          ? () => editor.stepChange(event.shiftKey ? -1 : 1)
          : plain && event.shiftKey && event.key === 'F6'
            ? () => void editor.startRename()
            : plain && event.key === 'F2'
              ? () => editor.stepProblem(event.shiftKey ? -1 : 1)
              : withShift && event.key.toLowerCase() === 'l'
                ? toClaude
                : undefined;
    if (!act) return;

    event.preventDefault();
    event.stopPropagation();
    act();
  }

  function openSearch() {
    if (editor.document === null) search.show(editor.buffer?.selectedText);
  }

  function onKeydown(event: KeyboardEvent) {
    // The text itself may have use for Escape: it takes back a second cursor.
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    if (search.shown) search.close();
    else void editor.close();
  }

  /** What the scroll bar marks: the changes, and over them the hits of the search. */
  function scrollMarks(): ScrollMark[] {
    const { buffer } = editor;
    if (!buffer) return [];
    const hits = search.shown ? [...new Set(editor.hitLines)] : [];

    return [
      ...editor.changes.map((lines) => ({ ...buffer.roomOf(lines), kind: 'change' as const })),
      ...(['warning', 'error'] as const).flatMap((kind) =>
        editor.problems
          .filter((problem) => problem.kind === kind)
          .map(({ line }) => ({ ...buffer.roomOf({ from: line, to: line }), kind })),
      ),
      ...hits.map((line) => ({
        ...buffer.roomOf({ from: line, to: line }),
        kind: 'hit' as const,
      })),
    ];
  }
</script>

<svelte:window onkeydowncapture={onWindowKey} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="editor" aria-label={path} inert={!editor.shown} onkeydown={onKeydown}>
  <header>
    <Button onclick={() => void editor.close()}>
      <svg aria-hidden="true" width="7" height="12" viewBox="0 0 7 12" fill="none">
        <path d="M6 1L1 6l5 5" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {t(BACK_TO[editor.origin])}
    </Button>
    {#if needsYou}
      <Badge tone="urgent">{t('sessions.state.needs_you')}</Badge>
    {/if}
    {#if editor.backs.length > 0 || editor.forwards.length > 0}
      <div class="group" role="group" aria-label={t('code.jump.places')}>
        {@render sign(
          'code.jump.back',
          'M12 7H2M6 3L2 7l4 4',
          editor.backs.length === 0,
          () => void editor.goBack(),
        )}
        {@render sign(
          'code.jump.forward',
          'M2 7h10M8 3l4 4-4 4',
          editor.forwards.length === 0,
          () => void editor.goForward(),
        )}
      </div>
    {/if}
    <h2>{name}</h2>
    {#if stuck}
      <i class="stuck" title={status.text}></i>
    {/if}
    <span class="folder"><bdi>{folder}</bdi></span>
    <div class="actions">
      {#if editor.changes.length > 0 && !document}
        <div class="group">
          <span class="count">
            {t('editor.change.count', {
              current: `${editor.change + 1}`,
              total: `${editor.changes.length}`,
            })}
          </span>
          {@render sign('editor.change.previous', 'M2 9l5-5 5 5', false, () =>
            editor.stepChange(-1),
          )}
          {@render sign('editor.change.next', 'M2 5l5 5 5-5', false, () => editor.stepChange(1))}
        </div>
      {/if}
      {#if editor.isMarkdown}
        <Segments
          label={t('file.view_label')}
          options={[
            { value: 'preview', label: t('file.preview') },
            { value: 'source', label: t('file.source') },
          ]}
          value={document ? 'preview' : 'source'}
          onPick={(view) => editor.showDocument(view === 'preview')}
        />
      {/if}
      {#if canTellClaude && !document}
        {@render sign(
          'editor.to_claude.action',
          'M1.5 2h11v7.5H6L3 12.5v-3H1.5zM4 5h6',
          false,
          toClaude,
        )}
      {/if}
      {#if !document}
        {@render sign(
          'editor.search',
          'M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM9.5 9.5L13 13',
          false,
          openSearch,
        )}
      {/if}
      {@render sign(
        copied ? 'console.code.copied' : 'console.code.copy',
        copied ? 'M2.5 7.5l3 3 6-7' : 'M5 5h7.5v7.5H5zM9 5V1.5H1.5V9H5',
        false,
        () => void copy(),
      )}
    </div>
  </header>

  <ConflictBar {editor} {t} />
  {#if search.shown && !document}
    <FileSearchBar {search} {t} />
  {/if}

  {#if document}
    <div class="paper">
      <article>
        {#if document.frontMatter !== null}
          <div class="front-matter" aria-label={t('file.front_matter')}>
            <CodeBlock code={document.frontMatter} language="yaml" {t} />
          </div>
        {/if}
        <AnswerText text={document.body} {t} />
      </article>
    </div>
  {:else}
    <div class="body">
      {#key editor.buffer}
        <div class="text" {@attach put}></div>
      {/key}
      <MarkedScrollbar
        view={editor.buffer?.scroller}
        changes={[editor.changes, editor.hitLines, editor.problems, search.shown]}
        marksOf={scrollMarks}
      />
    </div>
  {/if}

  <footer>
    {#if !document}
      <span>
        {t('editor.place', {
          line: `${editor.cursor.line + 1}`,
          column: `${editor.cursor.column + 1}`,
        })}
      </span>
      {#if editor.selected > 0}
        <span>{t('editor.selected', { count: `${editor.selected}` })}</span>
      {/if}
    {/if}
    {#if editor.problem && !document}
      <span class={['problem-text', editor.problem.kind]} title={editor.problem.text}>
        {editor.problem.text}
      </span>
    {/if}
    <span class="language">{editor.language}</span>
    {#if errors > 0}
      <span class="status bad" title={t('editor.problems.next')}>
        {t('editor.problems.errors', { count: `${errors}` })}
      </span>
    {/if}
    {#if warnings > 0}
      <span class="status wait" title={t('editor.problems.next')}>
        {t('editor.problems.warnings', { count: `${warnings}` })}
      </span>
    {/if}
    <span class={['status', status.tone]} role="status">{status.text}</span>
  </footer>
</section>

{#if editor.targets}
  <JumpTargets
    places={editor.targets.places}
    x={editor.targets.x}
    y={editor.targets.y}
    {t}
    onChoose={(place) => void editor.jumpTo(place)}
    onClose={() => (editor.targets = null)}
  />
{/if}

{#if editor.renaming.named}
  <RenameDialog
    renaming={editor.renaming}
    named={editor.renaming.named}
    projectPath={editor.projectPath}
    {t}
    onRename={(name) => editor.rename(name)}
  />
{/if}

{#snippet sign(label: TextKey, shape: string, disabled: boolean, onclick: () => void)}
  <Button variant="quiet" size="sm" icon label={t(label)} {disabled} {onclick}>
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
      <path d={shape} stroke="currentColor" stroke-width="1.5" />
    </svg>
  </Button>
{/snippet}

<style>
  .editor {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    background: var(--color-editor-background);
  }

  header {
    display: flex;
    flex: none;
    gap: var(--space-8);
    align-items: center;
    height: 44px;
    padding: 0 var(--space-12) 0 var(--space-16);
    background: var(--color-editor-gutter);
    border-bottom: 1px solid var(--color-editor-line);
  }

  .group {
    display: flex;
    flex: none;
    gap: var(--space-2);
    align-items: center;
  }

  h2 {
    margin: 0 0 0 var(--space-4);
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    white-space: nowrap;
  }

  .stuck {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--color-signal-your-turn);
    border-radius: var(--radius-full);
  }

  .folder {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-editor-line-number);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    /* A long path loses its start, not the folder the file is in. */
    direction: rtl;
  }

  .actions {
    display: flex;
    flex: none;
    gap: var(--space-8);
    align-items: center;
    margin-left: auto;
  }

  .count {
    padding-right: var(--space-4);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .body {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .text {
    flex: 1;
    min-width: 0;
    user-select: text;
  }

  .paper {
    flex: 1;
    min-height: 0;
    overflow: auto;
    container-type: inline-size;
    user-select: text;
    background: var(--color-surface-ink);
  }

  article {
    max-width: 820px;
    padding: var(--space-24) var(--space-24) var(--space-32);
  }

  .front-matter {
    margin-bottom: var(--space-16);
  }

  footer {
    display: flex;
    flex: none;
    gap: var(--space-20);
    align-items: center;
    height: 26px;
    padding: 0 var(--space-16);
    font-size: var(--font-size-xs);
    color: var(--color-editor-text);
    white-space: nowrap;
    background: var(--color-editor-gutter);
    border-top: 1px solid var(--color-editor-line);
  }

  .language {
    margin-left: auto;
  }

  .problem-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .problem-text.error {
    color: var(--color-feedback-error);
  }

  .problem-text.warning {
    color: var(--color-signal-your-turn);
  }

  .status {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .status.wait {
    color: var(--color-signal-your-turn);
  }

  .status.bad {
    color: var(--color-feedback-error);
  }

  /* What CodeMirror draws. Its own styles come later in the page, so these weigh more. */
  .text :global(.cm-editor.cm-editor) {
    height: 100%;
    color: var(--color-editor-text);
    background: none;
    outline: none;
  }

  .text :global(.cm-editor .cm-scroller) {
    font-family: var(--font-code);
    font-size: var(--font-size-md);
    font-variant-ligatures: none;
    line-height: 1.55;
  }

  /* Tower draws the upright bar itself, with marks in it; the one for long lines stays. */
  .text :global(.cm-editor .cm-scroller) {
    scrollbar-color: auto;
  }

  .text :global(.cm-editor .cm-scroller::-webkit-scrollbar:vertical) {
    width: 0;
  }

  .text :global(.cm-editor .cm-scroller::-webkit-scrollbar-corner) {
    background: transparent;
  }

  .text :global(.cm-editor .cm-content) {
    padding: var(--space-10) 0;
    caret-color: var(--color-text-strong);
  }

  .text :global(.cm-editor .cm-line) {
    padding: 0 var(--space-16) 0 var(--space-12);
  }

  .text :global(.cm-editor .cm-gutters) {
    color: var(--color-editor-line-number);
    background: var(--color-editor-background);
    border: 0;
  }

  .text :global(.cm-editor .cm-lineNumbers .cm-gutterElement) {
    min-width: 48px;
    padding: 0 var(--space-12) 0 var(--space-8);
  }

  .text :global(.cm-editor .cm-activeLine) {
    background: color-mix(in srgb, var(--color-editor-line-number) var(--tint-hover), transparent);
  }

  .text :global(.cm-editor .cm-activeLineGutter) {
    color: var(--color-text-strong);
    background: none;
  }

  .text :global(.cm-editor .cm-cursor) {
    border-left-color: var(--color-text-strong);
  }

  .text :global(.cm-editor .cm-selectionLayer .cm-selectionBackground) {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-line), transparent);
  }

  .text :global(.cm-editor .cm-matchingBracket) {
    color: inherit;
    background: color-mix(in srgb, var(--color-editor-function) var(--tint-selected), transparent);
    border-radius: var(--radius-xs);
  }

  .text :global(.cm-editor .cm-nonmatchingBracket) {
    color: inherit;
    background: none;
  }

  .text :global(.cm-editor .changed) {
    background: color-mix(in srgb, var(--color-editor-function) var(--tint-hover), transparent);
    box-shadow: inset 3px 0 var(--color-editor-function);
  }

  .text :global(.cm-editor .hit) {
    background: color-mix(in srgb, var(--color-brand-highlight) var(--tint-selected), transparent);
    border-radius: var(--radius-xs);
  }

  .text :global(.cm-editor .hit.current) {
    background: color-mix(in srgb, var(--color-brand-highlight) var(--tint-line), transparent);
    box-shadow: var(--ring) var(--color-brand-highlight);
  }

  /* With Strg held, a name with a definition reads as a link, as in the viewer. */
  .text :global(.cm-editor .jump) {
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  /* What is wrong is underlined; what nobody uses only steps back. */
  .text :global(.cm-editor .problem) {
    text-decoration: underline wavy;
    text-decoration-skip-ink: none;
    text-underline-offset: 3px;
  }

  .text :global(.cm-editor .problem.hint) {
    text-decoration-color: var(--color-editor-line-number);
  }

  .text :global(.cm-editor .problem.warning) {
    text-decoration-color: var(--color-signal-your-turn);
  }

  .text :global(.cm-editor .problem.error) {
    text-decoration-color: var(--color-feedback-error);
  }

  .text :global(.cm-editor .problem.unused) {
    text-decoration: none;
    opacity: var(--opacity-muted);
  }

  .text :global(.cm-editor .cm-problems) {
    max-width: 520px;
    padding: var(--space-8) var(--space-12);
  }

  .text :global(.cm-editor .cm-problems p) {
    margin: 0;
  }

  .text :global(.cm-editor .cm-problems .error) {
    color: var(--color-feedback-error);
  }

  .text :global(.cm-editor .cm-problems .warning) {
    color: var(--color-signal-your-turn);
  }

  /* Where a block that is dragged would land. */
  .text :global(.cm-editor .cm-drop-place) {
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent);
    border: 1px solid var(--color-brand-primary);
    border-radius: var(--radius-xs);
  }

  /* The suggestions look like every other menu, hung from the line at the name. */
  .text :global(.cm-editor .cm-tooltip.cm-tooltip) {
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-menu);
  }

  .text :global(.cm-editor .cm-tooltip.cm-tooltip-autocomplete) {
    border-top: 2px solid var(--color-brand-primary);
    border-radius: 0 0 var(--radius-md) var(--radius-md);
  }

  .text :global(.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul) {
    max-width: min(560px, 80vw);
    max-height: 280px;
    padding: var(--space-6);
    font-family: var(--font-code);
  }

  .text :global(.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul > li) {
    display: flex;
    gap: var(--space-16);
    align-items: baseline;
    justify-content: space-between;
    padding: var(--space-4) var(--space-10);
    border-radius: var(--radius-sm);
  }

  .text :global(.cm-editor .cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]) {
    color: var(--color-text-strong);
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent),
      transparent
    );
  }

  .text :global(.cm-editor .kind-function .cm-completionLabel) {
    color: var(--color-editor-function);
  }

  .text :global(.cm-editor .kind-type .cm-completionLabel) {
    color: var(--color-editor-type);
  }

  .text :global(.cm-editor .cm-completionMatchedText) {
    font-weight: var(--font-weight-strong);
    text-decoration: none;
  }

  .text :global(.cm-editor .cm-completionDetail) {
    margin: 0;
    overflow: hidden;
    font-style: normal;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
  }

  .text :global(.cm-editor .cm-tooltip.cm-completionInfo) {
    max-height: 260px;
    padding: var(--space-8) var(--space-12);
    overflow: auto;
  }
</style>
