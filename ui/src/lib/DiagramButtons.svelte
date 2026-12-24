<script lang="ts">
  // What can be done with a diagram, as buttons: in its head in the answer and in the head of
  // the large view.
  import Button from './Button.svelte';
  import type { DiagramActions } from './diagramActions.svelte';
  import type { Translate } from './i18n';

  let { actions, t }: { actions: DiagramActions; t: Translate } = $props();
</script>

{#if actions.isDrawing}
  <Button
    variant="quiet"
    icon
    pressed={actions.onPaper}
    label={t('drawing.paper')}
    onclick={() => (actions.onPaper = !actions.onPaper)}
  >
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="4.8" stroke="currentColor" stroke-width="1.3" />
      <path d="M7 2.2a4.8 4.8 0 0 1 0 9.6z" fill="currentColor" />
    </svg>
  </Button>
{/if}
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
  <Button
    variant="quiet"
    icon
    label={t('diagram.save_picture')}
    onclick={() => void actions.savePicture()}
  >
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path
        d="M4.5 2.5h-1A1.5 1.5 0 0 0 2 4v6.5A1.5 1.5 0 0 0 3.5 12h7a1.5 1.5 0 0 0 1.5-1.5V4a1.5 1.5 0 0 0-1.5-1.5h-1"
        stroke="currentColor"
        stroke-width="1.2"
      />
      <path d="M7 1.5v6.5M4.5 5.7L7 8.2l2.5-2.5" stroke="currentColor" stroke-width="1.5" />
    </svg>
  </Button>
{/if}
