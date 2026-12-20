<script lang="ts">
  // The pictures below the line of a tool call (spec 0003, BW1 to BW10): one as a card, with
  // the version before beside it if there is one, several as a strip. The room for a picture
  // is there before the picture is, so the conversation does not jump when it comes.
  import type { Translate } from './i18n';
  import { whenInSight } from './inSight';
  import type { PictureCall } from './picturesBelow';
  import type { ToolPicturesState } from './toolPicturesState.svelte';

  let {
    calls,
    pictures,
    t,
    onOpen,
  }: {
    calls: PictureCall[];
    pictures: ToolPicturesState;
    t: Translate;
    /** Shows the picture large in the viewer. */
    onOpen: (path: string) => void;
  } = $props();

  /** The measures of a single picture, once it is drawn. An SVG has none of its own. */
  let natural = $state<{ width: number; height: number } | null>(null);
  /** The calls whose picture cannot be drawn, e.g. because the file is damaged. */
  let broken = $state<Record<string, boolean>>({});

  const SVG = 'SVG';

  const single = $derived(calls.length === 1 ? calls[0] : undefined);
  const shown = $derived(single ? pictures.of(single.id) : undefined);

  function nameOf(path: string): string {
    return path.split('/').pop() ?? path;
  }

  function measure(event: Event) {
    const { naturalWidth, naturalHeight } = event.currentTarget as HTMLImageElement;
    natural = { width: naturalWidth, height: naturalHeight };
  }
</script>

{#if single}
  {#if shown?.kind === 'missing'}
    <p class="gone">{t('console.picture.missing')}</p>
  {:else if shown?.kind === 'notShown' || broken[single.id]}
    <p class="gone">{t('console.picture.not_shown')}</p>
  {:else}
    <div class="card" use:whenInSight={() => void pictures.load(single.id)}>
      <button
        class="shot"
        type="button"
        aria-label={t('file.open', { path: single.path })}
        onclick={() => onOpen(single.path)}
      >
        {#if shown?.kind === 'changed'}
          {#each [{ data: shown.before, text: t('console.picture.before') }, { data: shown.after, text: t('console.picture.after') }] as version (version.text)}
            <span class="version">
              <span class="stage">
                <img
                  class="vector"
                  src={version.data}
                  alt=""
                  draggable="false"
                  onerror={() => (broken[single.id] = true)}
                />
              </span>
              <span class="caption">{version.text}</span>
            </span>
          {/each}
        {:else}
          <span class="stage alone">
            {#if shown}
              <img
                class:vector={shown.format === SVG}
                src={shown.data}
                alt=""
                draggable="false"
                onload={measure}
                onerror={() => (broken[single.id] = true)}
              />
            {/if}
          </span>
        {/if}
      </button>
      <div class="meta">
        <span>
          {#if shown && shown.format !== SVG && natural}
            {t('console.picture.info', {
              width: `${natural.width}`,
              height: `${natural.height}`,
              format: shown.format,
            })}
          {:else}
            {shown?.format ?? ''}
          {/if}
        </span>
        <button class="open" type="button" onclick={() => onOpen(single.path)}>
          {t('console.picture.open')}
        </button>
      </div>
    </div>
  {/if}
{:else}
  <div class="strip">
    {#each calls as call (call.id)}
      {@const picture = pictures.of(call.id)}
      <button
        class="small"
        type="button"
        title={call.path}
        aria-label={t('file.open', { path: call.path })}
        onclick={() => onOpen(call.path)}
        use:whenInSight={() => void pictures.load(call.id)}
      >
        <span class="stage">
          {#if picture?.kind === 'missing'}
            <span class="note">{t('console.picture.missing')}</span>
          {:else if picture?.kind === 'notShown' || broken[call.id]}
            <span class="note">{t('console.picture.not_shown')}</span>
          {:else if picture}
            <img
              class:vector={picture.format === SVG}
              src={picture.kind === 'changed' ? picture.after : picture.data}
              alt=""
              draggable="false"
              onerror={() => (broken[call.id] = true)}
            />
          {/if}
        </span>
        <span class="name">{nameOf(call.path)}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  button {
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .card {
    width: fit-content;
    max-width: 100%;
    overflow: hidden;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .card:hover {
    border-color: var(--color-brand-secondary);
  }

  .shot {
    display: flex;
    width: 100%;
    height: 240px;
  }

  /* A transparent picture needs a ground it can be seen on. */
  .stage {
    display: grid;
    place-items: center;
    overflow: hidden;
    background: repeating-conic-gradient(
        var(--color-surface-raised) 0 25%,
        var(--color-surface-panel) 0 50%
      )
      0 0 / 16px 16px;
  }

  .stage img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .stage.alone {
    flex: 1;
    min-width: 280px;
    height: 100%;
  }

  .alone img {
    max-height: 240px;
  }

  /* An SVG has no size of its own to keep to: it is drawn as large as reads well. */
  .alone img.vector {
    height: 180px;
  }

  .version {
    display: flex;
    flex: 1;
    flex-direction: column;
    width: 220px;
    min-width: 0;
  }

  .version + .version {
    border-left: 1px solid var(--color-surface-line);
  }

  .version .stage {
    flex: 1;
    min-height: 0;
  }

  .version img {
    height: 160px;
  }

  .caption {
    padding: var(--space-4) var(--space-12);
    font-size: var(--font-size-sm);
    text-align: left;
    color: var(--color-text-faint);
  }

  .version:last-child .caption {
    color: var(--color-signal-done);
  }

  .meta {
    display: flex;
    gap: var(--space-16);
    align-items: center;
    justify-content: space-between;
    min-height: 30px;
    padding: 0 var(--space-12);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    border-top: 1px solid var(--color-surface-line);
  }

  .open {
    color: var(--color-text-muted);
    text-decoration: underline dotted;
  }

  .open:hover {
    color: var(--color-text-strong);
  }

  .strip {
    display: flex;
    gap: var(--space-8);
    max-width: 100%;
    padding-bottom: var(--space-4);
    overflow-x: auto;
  }

  .small {
    flex: none;
    width: 176px;
    overflow: hidden;
    text-align: left;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .small:hover {
    border-color: var(--color-brand-secondary);
  }

  .small .stage {
    width: 100%;
    height: 110px;
  }

  /* A screenshot fills the small card from its top; a drawing is shown as a whole. */
  .small img {
    width: 100%;
    height: 110px;
    object-fit: cover;
    object-position: top;
  }

  .small img.vector {
    padding: var(--space-8);
    object-fit: contain;
    object-position: center;
  }

  .small .name {
    display: block;
    padding: var(--space-4) var(--space-8);
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .note {
    padding: 0 var(--space-10);
    font-size: var(--font-size-sm);
    text-align: center;
    color: var(--color-text-muted);
  }

  .gone {
    width: fit-content;
    margin: 0;
    padding: var(--space-8) var(--space-12);
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }
</style>
