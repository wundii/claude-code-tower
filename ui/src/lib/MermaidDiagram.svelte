<script lang="ts">
  // A Mermaid diagram of an answer. Until it is drawn, and if it cannot be, the code stands
  // there instead, with Mermaid's reason.
  import { tick } from 'svelte';
  import { DiagramActions } from './diagramActions.svelte';
  import { diagramSave } from './diagramSave';
  import DiagramViewer from './DiagramViewer.svelte';
  import type { Translate } from './i18n';
  import { DRAWN_EVENT, drawMermaid, type Diagram } from './mermaid';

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

  let svg = $state.raw<Diagram | null>(null);
  /** The diagram is shown large. */
  let large = $state(false);
  const actions = new DiagramActions(() => svg?.svg ?? '', diagramSave());
  let shown = $state<HTMLDivElement>();
  let problem = $state<string | null>(null);

  $effect(() => {
    const wanted = code;
    let current = true;
    problem = null;
    draw(wanted).then(
      (drawn) => {
        if (!current) return;
        svg = drawn;
        // The diagram is higher than the text it replaces: the conversation may follow.
        void tick().then(() =>
          shown?.dispatchEvent(new CustomEvent(DRAWN_EVENT, { bubbles: true })),
        );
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

{#if problem !== null}
  <div class="problem" role="alert">
    <p>{t('console.code.diagram_failed')}</p>
    <pre>{problem}</pre>
  </div>
{:else if svg !== null}
  <div class="shown">
    <!-- The button in the corner opens it large, too; this is for the mouse. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <div
      class="diagram"
      role="img"
      aria-label={t('console.code.diagram')}
      bind:this={shown}
      onclick={() => (large = true)}
    >
      <!-- The SVG comes from Mermaid with `stricter`: no script, no links to other sites. -->
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html svg.svg}
    </div>
    <div class="corner">
      <button
        type="button"
        class:copied={actions.copied}
        title={actions.copied ? t('diagram.copied') : t('diagram.copy')}
        aria-label={actions.copied ? t('diagram.copied') : t('diagram.copy')}
        onclick={() => void actions.copy()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          {#if actions.copied}
            <path d="M2.5 7.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" />
          {:else}
            <rect x="4.5" y="4.5" width="8" height="8" rx="1.5" stroke="currentColor" />
            <path d="M9.5 2.5h-6a1 1 0 0 0-1 1v6" stroke="currentColor" />
          {/if}
        </svg>
      </button>
      {#if actions.canSave}
        <button
          type="button"
          title={t('diagram.save')}
          aria-label={t('diagram.save')}
          onclick={() => void actions.save()}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 2v7M4 6l3 3 3-3M2.5 11.5h9" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      {/if}
      <button
        type="button"
        title={t('diagram.open')}
        aria-label={t('diagram.open')}
        onclick={() => (large = true)}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path
            d="M8.5 2H12v3.5M5.5 12H2V8.5M12 2L8 6M2 12l4-4"
            stroke="currentColor"
            stroke-width="1.5"
          />
        </svg>
      </button>
    </div>
  </div>
  {#if actions.failed}
    <p class="failed" role="alert">{t('diagram.save_failed')}</p>
  {/if}
  {#if large}
    <DiagramViewer diagram={svg} {actions} {t} onClose={() => (large = false)} />
  {/if}
{:else}
  <p class="drawing" role="status">{t('console.code.drawing')}</p>
{/if}

<style>
  .shown {
    position: relative;
  }

  .corner {
    position: absolute;
    top: 8px;
    right: 8px;
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity 150ms;
  }

  .shown:hover .corner,
  .corner:focus-within {
    opacity: 1;
  }

  .corner button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 26px;
    color: var(--color-editor-text);
    background: var(--color-editor-gutter);
    border: 1px solid var(--color-editor-line-number);
    border-radius: 6px;
    cursor: pointer;
  }

  .corner button:hover {
    border-color: var(--color-brand-secondary);
  }

  .corner button.copied {
    color: var(--color-feedback-success);
    border-color: var(--color-feedback-success);
  }

  .failed {
    margin: 0;
    padding: 0 14px 10px;
    font-size: 12px;
    color: var(--color-feedback-error);
  }

  /* As wide as the conversation: the block around it would shrink to a small diagram. */
  .diagram {
    cursor: zoom-in;
    display: flex;
    justify-content: center;
    box-sizing: border-box;
    width: var(--conversation-width, 100%);
    max-width: 100%;
    padding: 16px;
    overflow: auto;
    background: var(--color-surface-panel);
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

  .drawing,
  .problem p {
    margin: 0;
    padding: 12px 14px;
    font-size: 12px;
    color: var(--color-text-muted);
  }

  .problem pre {
    margin: 0;
    padding: 0 14px 12px;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--color-feedback-error);
    white-space: pre-wrap;
  }
</style>
