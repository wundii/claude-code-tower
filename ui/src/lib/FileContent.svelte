<script lang="ts">
  // What a file holds: its text with line numbers, coloured like in an editor, the document a
  // Markdown file describes, a picture, the pages of a PDF or a player for a sound. The viewer, the files of a
  // session and the preview of the search show it.
  import { untrack } from 'svelte';
  import AnswerText from './AnswerText.svelte';
  import type { Locale } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import { codeJump } from './codeJump';
  import type { FileViewState } from './fileView.svelte';
  import { splitFrontMatter } from './frontMatter';
  import type { Translate } from './i18n';
  import ImageView from './ImageView.svelte';
  import { findPlace } from './linePlace';
  import { provideImages } from './markdownImages';
  import PdfView from './PdfView.svelte';
  import SoundPlayer from './SoundPlayer.svelte';
  import { soundsOfAnswers } from './sounds';
  import type { FileSearchState } from './fileSearch.svelte';
  import FileSearchBar from './FileSearchBar.svelte';
  import { clearTextMarks, markTextRanges, textRanges } from './searchMarks';

  let {
    file,
    locale,
    t,
    onShow,
    asSource = file.asSource,
    above = 0.25,
    found = '',
    search,
  }: {
    file: FileViewState;
    locale: Locale;
    t: Translate;
    /** Shows another picture or sound of the folder. */
    onShow: (path: string) => void;
    /** Shows a Markdown file as its source. */
    asSource?: boolean;
    /** How much of the room lies above the lines to begin at: 0.5 puts them in the middle. */
    above?: number;
    /** The text to mark wherever it stands in the source. */
    found?: string;
    /** The search in the file, where whoever shows it offers one. */
    search?: FileSearchState;
  } = $props();

  /** Strg+Klick on a name, where whoever shows files provides it (spec 0035). */
  const jump = codeJump();

  /** What plays a sound, where whoever shows files provides it (spec 0051). */
  const sounds = soundsOfAnswers();

  const nameOf = (path: string) => path.split('/').pop() ?? path;

  // A document shows the pictures it names.
  provideImages((source) => file.loadImage(source));

  const view = $derived(file.view);
  const asDocument = $derived(view?.kind === 'text' && view.language === 'markdown' && !asSource);
  const document = $derived(
    asDocument && view?.kind === 'text' ? splitFrontMatter(view.text) : null,
  );

  /** The lines to begin at, where they are in the file now. */
  const marked = $derived(
    view?.kind === 'text' && file.place !== null ? findPlace(view.text, file.place) : null,
  );
  /** The other places of the same change, marked as well. */
  const alsoMarked = $derived.by(() => {
    if (view?.kind !== 'text') return [];
    const text = view.text;

    return (file.place?.others ?? []).map((place) => findPlace(text, place));
  });
  let body = $state<HTMLDivElement>();

  // Brings the lines into view, with some of what stands before them. Not with
  // `scrollIntoView`: it would scroll the place the viewer slides into, too.
  $effect(() => {
    if (marked === null || !body || asDocument) return;

    const lines = body.querySelector('.marked');
    if (!lines) return;

    const top = lines.getBoundingClientRect().top - body.getBoundingClientRect().top;
    body.scrollTop += top - body.clientHeight * above;
  });

  /** What is searched in the file: the open search, else the text found from outside. */
  const wanted = $derived(search?.shown ? search.query : found);
  /** The places of it, found anew when the text is drawn anew, e.g. with its colours. */
  let places = $state.raw<Range[]>([]);

  $effect(() => {
    void file.tokens;
    const text = asDocument
      ? body?.querySelector('.document')
      : body?.querySelector('pre:not(.numbers)');
    const hits = view?.kind === 'text' && text ? textRanges(text, wanted) : [];
    places = hits;
    untrack(() => search?.found(hits.length));
  });

  $effect(() => {
    const current = search?.shown ? search.position : -1;
    markTextRanges(places, current);
    if (current >= 0 && places[current]) bringIntoView(places[current]);
    return clearTextMarks;
  });

  /** Scrolls the place into sight, if it is not, with some of what stands before it. */
  function bringIntoView(place: Range) {
    if (!body) return;
    const at = place.getBoundingClientRect();
    const room = body.getBoundingClientRect();
    if (at.top < room.top || at.bottom > room.bottom) {
      body.scrollTop += at.top - room.top - body.clientHeight / 3;
    }
    if (at.left < room.left || at.right > room.right) {
      body.scrollLeft += at.left - room.left - body.clientWidth / 3;
    }
  }
</script>

{#if search?.shown}
  <FileSearchBar {search} {t} />
{/if}

<div
  bind:this={body}
  class="body"
  class:source={!asDocument}
  class:paper={asDocument || view?.kind === 'audio'}
  class:still={view?.kind === 'image' || view?.kind === 'pdf'}
>
  {#if view?.kind === 'image'}
    <ImageView
      picture={view}
      {locale}
      {t}
      {onShow}
      group={file.group}
      loadThumb={(shown) => file.loadPicture(shown)}
    />
  {:else if view?.kind === 'pdf'}
    {#key view}
      <PdfView pdf={view} {file} {locale} {t} />
    {/key}
  {:else if view?.kind === 'audio' && sounds}
    <div class="sound">
      <SoundPlayer
        sounds={view.siblings.map((file) => ({ title: nameOf(file), file }))}
        opened={{ file: view.path, changed: view.changed }}
        load={sounds.load}
        desk={sounds.desk}
        onchoose={onShow}
        {t}
      />
    </div>
  {:else if view?.kind === 'text' && document}
    <article class="document">
      {#if document.frontMatter !== null}
        <div class="front-matter" aria-label={t('file.front_matter')}>
          <CodeBlock code={document.frontMatter} language="yaml" {t} />
        </div>
      {/if}
      <AnswerText text={document.body} {t} />
    </article>
    {#if view.shortened}
      <p>{t('file.shortened')}</p>
    {/if}
  {:else if view?.kind === 'text'}
    <CodeBlock
      code={view.text}
      language={view.language}
      numbered
      {marked}
      {alsoMarked}
      tokens={file.tokens}
      jumpFrom={jump && file.tokens
        ? (line, column) => jump.definitions(view.path, line, column)
        : undefined}
      onJump={(line, column, place) =>
        jump?.jump({ path: view.path, line, column }, place, file.projectPath)}
      {t}
    />
    {#if view.shortened}
      <p>{t('file.shortened')}</p>
    {/if}
  {:else if view?.kind === 'missing'}
    <p>{t('file.missing')}</p>
  {:else if view?.kind === 'notText' || view?.kind === 'audio'}
    <p>{t('file.not_text')}</p>
  {/if}
</div>

<style>
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  /* A file has the editor's colours wherever it is shown, unless Markdown is read as a
     document or a sound is played: everything in it that asks for the app's colours gets these instead. */
  .body:not(.paper) {
    --color-text-normal: var(--color-editor-text);
    --color-surface-panel: var(--color-editor-background);
    --color-surface-line: var(--color-editor-line);
    --color-surface-line-strong: var(--color-editor-line);
    --code-line-number: var(--color-editor-line-number);
    --code-gutter: var(--color-editor-background);

    background: var(--color-editor-background);
  }

  /* Markdown read as a document looks like an answer in the conversation: Tower's colours.
     Its wide tables measure their room against this view, not against the window. */
  .body.paper {
    container-type: inline-size;
    background: var(--color-surface-ink);
  }

  /* A picture fills the room and moves in it; nothing scrolls. */
  .body.still {
    overflow: hidden;
  }

  /* The code fills the view: no frame of its own. */
  .body.source :global(.block) {
    border: 0;
    border-radius: 0;
  }

  .document {
    max-width: 820px;
    padding: var(--space-24) var(--space-24) var(--space-32);
  }

  /* The player takes no more than the room there is: a long list scrolls within it. */
  .sound {
    display: flex;
    align-items: flex-start;
    box-sizing: border-box;
    max-width: 820px;
    height: 100%;
    padding: var(--space-24);
  }

  .front-matter {
    margin-bottom: var(--space-16);
  }

  p {
    margin: var(--space-16);
    color: var(--color-text-normal);
  }

  /* Its own names: the search in the conversation may be open at the same time. */
  :global(::highlight(tower-file-search)) {
    color: var(--color-text-strong);
    background-color: color-mix(
      in srgb,
      var(--color-brand-highlight) var(--tint-line),
      transparent
    );
  }

  :global(::highlight(tower-file-search-current)) {
    color: var(--color-surface-ink);
    background-color: var(--color-brand-highlight);
  }
</style>
