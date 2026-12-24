<script lang="ts">
  // The box around a diagram of an answer, on a canvas: a Mermaid diagram on a dotted grid, or
  // a drawing on the ground of the conversation. Its head names it, switches between it and
  // its code, and has what can be done with it. A high one is cut and fades out; "Ganz
  // ansehen" opens it large. Until it is drawn, and if it cannot be, its reason stands there.
  import { tick } from 'svelte';
  import Button from './Button.svelte';
  import CodeBlock from './CodeBlock.svelte';
  import { DiagramActions, type DiagramFailure, type DiagramSort } from './diagramActions.svelte';
  import DiagramButtons from './DiagramButtons.svelte';
  import DiagramPicture from './DiagramPicture.svelte';
  import { diagramSave } from './diagramSave';
  import DiagramViewer from './DiagramViewer.svelte';
  import type { TextKey } from './bridge';
  import type { Translate } from './i18n';
  import { DRAWN_EVENT, type Diagram } from './mermaid';

  let {
    kind,
    title,
    code,
    diagram,
    problem,
    t,
  }: {
    kind: DiagramSort;
    title: string;
    code: string;
    /** What is drawn, or `null` while it is not there or cannot be. */
    diagram: Diagram | null;
    /** Why it cannot be drawn. */
    problem: string | null;
    t: Translate;
  } = $props();

  const FAILURE_TEXTS: Record<DiagramFailure, TextKey> = {
    copy: 'diagram.copy_failed',
    save: 'diagram.save_failed',
    save_picture: 'diagram.save_picture_failed',
  };

  const isDrawing = $derived(kind === 'drawing');
  const sortName = $derived(t(isDrawing ? 'drawing.title' : 'console.code.diagram'));
  /** The code is shown in place of the diagram. */
  let asCode = $state(false);
  /** The diagram is shown large. */
  let large = $state(false);
  /** The diagram is higher than the canvas and cut. */
  let cut = $state(false);
  let canvas = $state<HTMLDivElement>();
  // A block stays what it is: what it was first is what it can do.
  // svelte-ignore state_referenced_locally
  const actions = new DiagramActions(
    kind,
    () => diagram,
    () => code,
    diagramSave(),
    () => t(isDrawing ? 'drawing.file_name' : 'diagram.file_name'),
  );

  $effect(() => {
    if (diagram === null) return;
    void tick().then(() => {
      cut = canvas ? canvas.scrollHeight > canvas.clientHeight + 1 : false;
      // The diagram is higher than the text it replaces: the conversation may follow.
      canvas?.dispatchEvent(new CustomEvent(DRAWN_EVENT, { bubbles: true }));
    });
  });
</script>

<div class="frame">
  <div class="head">
    <svg class="mark" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
      <path d="M5 0L10 5L5 10L0 5z" fill="currentColor" />
    </svg>
    <span class="title">{title}</span>
    <div class="views" role="group" aria-label={t('file.view_label')}>
      <button type="button" aria-pressed={!asCode} onclick={() => (asCode = false)}>
        {sortName}
      </button>
      <button type="button" aria-pressed={asCode} onclick={() => (asCode = true)}>
        {t('console.code.code')}
      </button>
    </div>
    <span class="grow"></span>
    {#if diagram !== null}
      <DiagramButtons {actions} {t} />
      <Button
        variant="quiet"
        icon
        label={t(isDrawing ? 'drawing.open' : 'diagram.open')}
        onclick={() => (large = true)}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path
            d="M8.5 2H12v3.5M5.5 12H2V8.5M12 2L8 6M2 12l4-4"
            stroke="currentColor"
            stroke-width="1.5"
          />
        </svg>
      </Button>
    {/if}
  </div>

  {#if asCode}
    <CodeBlock {code} language={isDrawing ? 'svg' : 'mermaid'} headless {t} />
  {:else if problem !== null}
    <div class="problem" role="alert">
      <p>{t(isDrawing ? 'drawing.failed' : 'console.code.diagram_failed')}</p>
      <pre>{problem}</pre>
    </div>
  {:else if diagram !== null}
    <div
      class="canvas"
      class:cut
      class:grid={!isDrawing}
      style:--ground="var({actions.ground})"
      bind:this={canvas}
    >
      <!-- The button in the head opens it large, too; this is for the mouse. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <div class="diagram" role="img" aria-label={title} onclick={() => (large = true)}>
        <DiagramPicture {diagram} />
      </div>
      {#if cut}
        <div class="fade">
          <Button onclick={() => (large = true)}>{t('diagram.whole')}</Button>
        </div>
      {/if}
    </div>
  {:else}
    <p class="drawing" role="status">{t('console.code.drawing')}</p>
  {/if}
  {#if actions.failed !== null}
    <p class="failed" role="alert">{t(FAILURE_TEXTS[actions.failed])}</p>
  {/if}
</div>

{#if large && diagram !== null}
  <DiagramViewer {diagram} title={sortName} {actions} {t} onClose={() => (large = false)} />
{/if}

<style>
  /* The answer shrinks to its text; the diagram takes the full width of the conversation. */
  .frame {
    box-sizing: border-box;
    width: var(--conversation-width);
    max-width: 100%;
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .head {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    height: 38px;
    padding: 0 var(--space-6) 0 var(--space-12);
    font-size: var(--font-size-sm);
    background: var(--color-surface-raised);
    border-bottom: 1px solid var(--color-surface-line-strong);
    user-select: none;
  }

  .mark {
    flex: none;
    color: var(--color-brand-primary);
  }

  .title {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    white-space: nowrap;
  }

  .views {
    display: flex;
    margin-left: var(--space-4);
    overflow: hidden;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .views button {
    height: 24px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .views button:hover {
    color: var(--color-text-strong);
  }

  .views button[aria-pressed='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .grow {
    flex: 1;
  }

  .canvas {
    position: relative;
    max-height: 420px;
    overflow: hidden;
    background-color: var(--ground);
  }

  /* A dotted grid, like a board to draw on. */
  .grid {
    background-image: radial-gradient(
      color-mix(in srgb, var(--color-text-muted) var(--tint-soft), transparent) 1px,
      transparent 1px
    );
    background-size: 16px 16px;
  }

  .diagram {
    display: flex;
    justify-content: center;
    padding: var(--space-20) var(--space-16);
    cursor: zoom-in;
  }

  /* Mermaid gives the SVG its own width as `max-width`; it is not drawn larger than that. */
  .diagram :global(svg),
  .diagram :global(img) {
    width: 100%;
    height: auto;
  }

  /* A link in a diagram would lead the window of Tower away. */
  .diagram :global(a) {
    pointer-events: none;
  }

  .fade {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    height: 72px;
    padding-bottom: var(--space-12);
    background: linear-gradient(180deg, transparent, var(--ground) 80%);
  }

  .drawing,
  .problem p {
    margin: 0;
    padding: var(--space-12) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .problem pre {
    margin: 0;
    padding: 0 var(--space-16) var(--space-12);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-feedback-error);
    white-space: pre-wrap;
  }

  .failed {
    margin: 0;
    padding: var(--space-8) var(--space-16);
    font-size: var(--font-size-sm);
    color: var(--color-feedback-error);
  }
</style>
