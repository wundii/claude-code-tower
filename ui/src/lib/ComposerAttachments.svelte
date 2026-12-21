<script lang="ts">
  // What goes along with the next message, as small chips above the text: the images, each
  // with a button to take it away again, and the large texts that were pasted, each to look
  // at and to take away. Below them the reason if an image could not be added. Nothing is
  // drawn while there is none of that.
  import Button from './Button.svelte';
  import type { Locale } from './bridge';
  import { problemText, type ComposerState } from './composer.svelte';
  import type { Translate } from './i18n';
  import { without, type PastedText } from './pastedText';

  let {
    composer,
    sessionId,
    draft,
    t,
    locale,
    onDraft,
    onLook = () => {},
  }: {
    composer: ComposerState;
    sessionId: string;
    /** The text of the field; a pasted text counts as long as its placeholder stands in it. */
    draft: string;
    t: Translate;
    locale: Locale;
    /** Changes the text of the field: a pasted text that is taken away takes its placeholder along. */
    onDraft: (text: string) => void;
    /** Shows the image at this place large. */
    onLook?: (index: number) => void;
  } = $props();

  const images = $derived(composer.images(sessionId));
  const problem = $derived(composer.problemAt === sessionId ? composer.problem : null);
  const pastes = $derived(composer.pastes(sessionId, draft));
  /** The number of the pasted text that is shown in full, or `null`. */
  let shownNumber = $state<number | null>(null);
  const shown = $derived(pastes.find((paste) => paste.number === shownNumber) ?? null);

  // Without its placeholder the text does not go along. It is kept aside until the message is
  // sent: Ctrl+Z brings the placeholder back.
  function removePaste(paste: PastedText) {
    onDraft(without(draft, paste));
  }
</script>

{#snippet cross()}
  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none">
    <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.4" />
  </svg>
{/snippet}

{#if images.length > 0 || pastes.length > 0 || problem !== null}
  <div class="attachments">
    {#if images.length > 0 || pastes.length > 0}
      <ul aria-label={t('console.attachment.list')}>
        {#each images as image, index (image.id)}
          {@const number = `${index + 1}`}
          <li class="image">
            <button
              type="button"
              class="thumb"
              title={t('console.attachment.image', { number })}
              aria-label={t('console.attachment.image', { number })}
              onclick={() => onLook(index)}
            >
              <img src={image.url} alt="" />
            </button>
            <span>{t('console.attachment.image', { number })}</span>
            <Button
              variant="quiet"
              size="sm"
              icon
              label={t('console.attachment.remove', { number })}
              onclick={() => composer.remove(sessionId, image.id)}
            >
              {@render cross()}
            </Button>
          </li>
        {/each}
        {#each pastes as paste (paste.number)}
          {@const number = `${paste.number}`}
          <li class="text" class:open={paste.number === shownNumber}>
            <button
              type="button"
              class="look"
              title={t('console.paste.show', { number })}
              aria-label={t('console.paste.show', { number })}
              aria-expanded={paste.number === shownNumber}
              onclick={() => (shownNumber = paste.number === shownNumber ? null : paste.number)}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M3 1.5h5.5L11 4v8.5H3z" stroke="currentColor" stroke-width="1.2" />
                <path d="M5 6.5h4M5 8.5h4M5 10.5h2.5" stroke="currentColor" stroke-width="1.1" />
              </svg>
              {t('console.paste.chip', { number })}
            </button>
            <Button
              variant="quiet"
              size="sm"
              icon
              label={t('console.paste.remove', { number })}
              onclick={() => removePaste(paste)}
            >
              {@render cross()}
            </Button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if shown !== null}
      <pre>{shown.text}</pre>
    {/if}
    {#if problem !== null}
      <p class="problem" role="alert">
        <span>{problemText(t, locale, problem)}</span>
        <Button
          variant="quiet"
          size="sm"
          icon
          label={t('console.attachment.dismiss')}
          onclick={() => (composer.problem = null)}
        >
          {@render cross()}
        </Button>
      </p>
    {/if}
  </div>
{/if}

<style>
  .attachments {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-10) var(--space-12) 0;
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: inline-flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 42px;
    padding: var(--space-4) var(--space-4) var(--space-4) var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  li.open {
    border-color: var(--color-brand-secondary);
  }

  .thumb {
    display: block;
    width: 34px;
    height: 34px;
    padding: 0;
    overflow: hidden;
    cursor: zoom-in;
    background: var(--color-surface-ink);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    transition: border-color var(--motion-fast) var(--ease);
  }

  .thumb:hover,
  .thumb:focus-visible {
    border-color: var(--color-brand-primary);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .look {
    display: inline-flex;
    gap: var(--space-6);
    align-items: center;
    height: 34px;
    padding: 0 var(--space-4) 0 var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
    transition: color var(--motion-fast) var(--ease);
  }

  .look:hover,
  .look:focus-visible {
    color: var(--color-text-strong);
  }

  pre {
    max-height: 160px;
    margin: 0;
    padding: var(--space-8) var(--space-10);
    overflow: auto;
    font-family: 'Fira Code', monospace;
    font-size: var(--font-size-sm);
    line-height: 1.45;
    color: var(--color-text-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  p {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    margin: 0;
    padding: var(--space-6) var(--space-6) var(--space-6) var(--space-10);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    border: 1px dashed var(--color-feedback-error);
    border-radius: var(--radius-md);
  }

  p span {
    flex: 1;
    min-width: 0;
  }
</style>
