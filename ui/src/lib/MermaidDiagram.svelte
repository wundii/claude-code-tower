<script lang="ts">
  // A Mermaid diagram of an answer, on a canvas with a dotted grid. Its head names the kind of
  // diagram, switches between the diagram and its code, and copies it as a picture, copies
  // its code, saves or opens it large.
  // A high diagram is cut and fades out; "Ganz ansehen" opens it large. Until it is drawn,
  // and if it cannot be, its reason stands there.
  import Button from './Button.svelte';
  import { tick } from 'svelte';
  import type { TextKey } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import { DiagramActions } from './diagramActions.svelte';
  import { diagramSave } from './diagramSave';
  import DiagramViewer from './DiagramViewer.svelte';
  import type { Translate } from './i18n';
  import { DRAWN_EVENT, diagramKind, drawMermaid, type Diagram, type DiagramKind } from './mermaid';

  let {
    code,
    t,
    draw = drawMermaid,
  }: {
    code: string;
    t: Translate;
    /** Draws the diagram; the tests give another. */
    draw?: (code: string) => Promise<Diagram>;
  } = $props();

  const KIND_TEXTS: Record<DiagramKind, TextKey> = {
    flowchart: 'diagram.kind.flowchart',
    sequence: 'diagram.kind.sequence',
    class: 'diagram.kind.class',
    state: 'diagram.kind.state',
    er: 'diagram.kind.er',
    gantt: 'diagram.kind.gantt',
    pie: 'diagram.kind.pie',
    mindmap: 'diagram.kind.mindmap',
    timeline: 'diagram.kind.timeline',
    git: 'diagram.kind.git',
    journey: 'diagram.kind.journey',
    other: 'console.code.diagram',
  };

  const title = $derived(t(KIND_TEXTS[diagramKind(code)]));
  let svg = $state.raw<Diagram | null>(null);
  let problem = $state<string | null>(null);
  /** The code is shown in place of the diagram. */
  let asCode = $state(false);
  /** The diagram is shown large. */
  let large = $state(false);
  /** The diagram is higher than the canvas and cut. */
  let cut = $state(false);
  let canvas = $state<HTMLDivElement>();
  const actions = new DiagramActions(
    () => svg,
    () => code,
    diagramSave(),
  );

  $effect(() => {
    const wanted = code;
    let current = true;
    problem = null;
    draw(wanted).then(
      (drawn) => {
        if (!current) return;
        svg = drawn;
        void tick().then(() => {
          cut = canvas ? canvas.scrollHeight > canvas.clientHeight + 1 : false;
          // The diagram is higher than the text it replaces: the conversation may follow.
          canvas?.dispatchEvent(new CustomEvent(DRAWN_EVENT, { bubbles: true }));
        });
      },
      (error: unknown) => {
        if (!current) return;
        svg = null;
        problem = error instanceof Error ? error.message : String(error);
      },
    );
    return () => {
      current = false;
    };
  });
</script>

<div class="mermaid">
  <div class="head">
    <svg class="mark" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
      <path d="M5 0L10 5L5 10L0 5z" fill="currentColor" />
    </svg>
    <span class="title">{title}</span>
    <div class="views" role="group" aria-label={t('file.view_label')}>
      <button type="button" aria-pressed={!asCode} onclick={() => (asCode = false)}>
        {t('console.code.diagram')}
      </button>
      <button type="button" aria-pressed={asCode} onclick={() => (asCode = true)}>
        {t('console.code.code')}
      </button>
    </div>
    <span class="grow"></span>
    {#if svg !== null}
      <Button
        variant="quiet"
        icon
        tone={actions.copied ? 'success' : undefined}
        label={actions.copied ? t('diagram.copied') : t('diagram.copy')}
        onclick={() => void actions.copy()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          {#if actions.copied}
            <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
          {:else}
            <rect x="2" y="2.5" width="10" height="9" rx="1.5" stroke="currentColor" />
            <path d="M2.5 10l3-3 2.5 2.5 1.5-1.5 2 2" stroke="currentColor" />
            <circle cx="9.3" cy="5.3" r="0.9" fill="currentColor" />
          {/if}
        </svg>
      </Button>
      <Button
        variant="quiet"
        icon
        tone={actions.sourceCopied ? 'success' : undefined}
        label={actions.sourceCopied ? t('diagram.source_copied') : t('diagram.copy_source')}
        onclick={() => void actions.copySource()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          {#if actions.sourceCopied}
            <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
          {:else}
            <path
              d="M4.5 4L1.5 7l3 3M9.5 4l3 3-3 3M8 2.5l-2 9"
              stroke="currentColor"
              stroke-width="1.3"
            />
          {/if}
        </svg>
      </Button>
      {#if actions.canSave}
        <Button variant="quiet" icon label={t('diagram.save')} onclick={() => void actions.save()}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 2v7M4 6l3 3 3-3M2.5 11.5h9" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </Button>
      {/if}
      <Button variant="quiet" icon label={t('diagram.open')} onclick={() => (large = true)}>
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
    <CodeBlock {code} language="mermaid" headless {t} />
  {:else if problem !== null}
    <div class="problem" role="alert">
      <p>{t('console.code.diagram_failed')}</p>
      <pre>{problem}</pre>
    </div>
  {:else if svg !== null}
    <div class="canvas" class:cut bind:this={canvas}>
      <!-- The button in the head opens it large, too; this is for the mouse. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <div class="diagram" role="img" aria-label={title} onclick={() => (large = true)}>
        <!-- The SVG comes from Mermaid with `stricter`: no script, no links to other sites. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        {@html svg.svg}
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
    <p class="failed" role="alert">
      {t(actions.failed === 'copy' ? 'diagram.copy_failed' : 'diagram.save_failed')}
    </p>
  {/if}
</div>

{#if large && svg !== null}
  <DiagramViewer diagram={svg} {actions} {t} onClose={() => (large = false)} />
{/if}

<style>
  /* The answer shrinks to its text; the diagram takes the full width of the conversation. */
  .mermaid {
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

  /* A dotted grid, like a board to draw on. */
  .canvas {
    position: relative;
    max-height: 420px;
    overflow: hidden;
    background-color: var(--color-surface-panel);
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
  .diagram :global(svg) {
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
    background: linear-gradient(180deg, transparent, var(--color-surface-panel) 80%);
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
