<script lang="ts">
  // A small button that opens the user's templates. The popup lies above the nearest
  // positioned element around the button, which is the composer. A click on a template hands
  // it to `onPick`; each can be renamed and deleted, and the text of the field can be kept as
  // a new one. Escape or a click next to the popup close it.
  import { cubicOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { Template, TemplateError } from './bridge';
  import { templateErrorText, type ComposerState } from './composer.svelte';
  import type { Translate } from './i18n';
  import { MOTION_MEDIUM, motionDuration } from './motion';

  let {
    composer,
    draft,
    t,
    onPick,
    onClose,
  }: {
    composer: ComposerState;
    /** The text of the field, which can be kept as a template. */
    draft: string;
    t: Translate;
    onPick: (template: Template) => void;
    /** The popup was closed without a choice. */
    onClose: () => void;
  } = $props();

  let open = $state(false);
  let newName = $state('');
  /** The name of the template that is being renamed, and what the user typed for it. */
  let renaming = $state<string | null>(null);
  let renamed = $state('');
  /** The name of the template whose deletion waits for a second click. */
  let removing = $state<string | null>(null);
  let error = $state<TemplateError | null>(null);
  let popup = $state<HTMLDivElement>();

  const hasText = $derived(draft.trim() !== '');

  function show() {
    newName = '';
    renaming = null;
    removing = null;
    error = null;
    open = true;
    void composer.loadTemplates();
  }

  function close() {
    open = false;
    onClose();
  }

  // The keyboard starts in the popup.
  $effect(() => {
    if (open) popup?.querySelector<HTMLElement>('.use, input')?.focus();
  });

  function pick(template: Template) {
    open = false;
    onPick(template);
  }

  async function save() {
    error = await composer.addTemplate(newName, draft);
    if (error === null) newName = '';
  }

  function startRename(template: Template) {
    removing = null;
    error = null;
    renaming = template.name;
    renamed = template.name;
  }

  async function rename() {
    if (renaming === null) return;

    error = await composer.renameTemplate(renaming, renamed);
    if (error === null) renaming = null;
  }

  async function remove(template: Template) {
    if (removing !== template.name) {
      renaming = null;
      removing = template.name;
      return;
    }

    removing = null;
    error = await composer.removeTemplate(template.name);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    event.stopPropagation();
    // Escape first leaves what was begun, then the popup.
    if (renaming !== null || removing !== null) {
      renaming = null;
      removing = null;
    } else {
      close();
    }
  }

  /** Runs `action` on Enter, e.g. in a field that has no form of its own. */
  function onEnter(action: () => Promise<void>) {
    return (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.isComposing) return;

      event.preventDefault();
      void action();
    };
  }

  /** Fades the popup in or out while it moves a few pixels up from below. */
  function rise(_node: Element, { duration }: { duration: number }): TransitionConfig {
    return {
      duration: motionDuration(duration),
      easing: cubicOut,
      css: (progress) =>
        `opacity: ${progress}; transform: translateY(${(1 - progress) * 8}px) scale(${0.97 + progress * 0.03})`,
    };
  }
</script>

<button
  class="trigger"
  class:open
  type="button"
  title={t('console.templates.open')}
  aria-label={t('console.templates.open')}
  aria-haspopup="dialog"
  aria-expanded={open}
  onclick={() => (open ? close() : show())}
>
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M4 2.5h5.5L12 5v8.5H4z" stroke="currentColor" stroke-width="1.4" />
    <path d="M6 7.5h4M6 9.5h4M6 11.5h2.5" stroke="currentColor" stroke-width="1.2" />
  </svg>
</button>

{#if open}
  <div class="backdrop" role="presentation" onclick={close}></div>
  <div
    class="popup"
    role="dialog"
    tabindex="-1"
    aria-label={t('console.templates.open')}
    bind:this={popup}
    onkeydown={onKeydown}
    transition:rise={{ duration: MOTION_MEDIUM }}
  >
    <div class="title" aria-hidden="true">{t('console.templates.open')}</div>
    {#if composer.templates.length === 0}
      <p class="empty">{t('console.templates.empty')}</p>
    {:else}
      <ul>
        {#each composer.templates as template (template.name)}
          <li>
            {#if renaming === template.name}
              <input
                type="text"
                autocomplete="off"
                spellcheck="false"
                aria-label={t('console.templates.new_name', { name: template.name })}
                bind:value={renamed}
                onkeydown={onEnter(rename)}
              />
              <button type="button" class="plain" onclick={() => void rename()}>
                {t('console.templates.rename_done')}
              </button>
            {:else}
              <button
                type="button"
                class="use"
                title={t('console.templates.use', { name: template.name })}
                onclick={() => pick(template)}
              >
                <span class="name">{template.name}</span>
                <span class="text">{template.text}</span>
              </button>
              {#if removing === template.name}
                <button type="button" class="plain danger" onclick={() => void remove(template)}>
                  {t('console.templates.remove', { name: template.name })}
                </button>
              {:else}
                <button
                  type="button"
                  class="icon"
                  title={t('console.templates.rename', { name: template.name })}
                  aria-label={t('console.templates.rename', { name: template.name })}
                  onclick={() => startRename(template)}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.5 11.5l.6-2.6 6-6 2 2-6 6z"
                      stroke="currentColor"
                      stroke-width="1.2"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  class="icon"
                  title={t('console.templates.remove', { name: template.name })}
                  aria-label={t('console.templates.remove', { name: template.name })}
                  onclick={() => void remove(template)}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.5 4h9M5.5 4V2.5h3V4M3.8 4l.6 7.5h5.2l.6-7.5"
                      stroke="currentColor"
                      stroke-width="1.2"
                    />
                  </svg>
                </button>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if error !== null}
      <p class="error" role="alert">{templateErrorText(t, error)}</p>
    {/if}

    <div class="new">
      <input
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder={t('console.templates.name')}
        aria-label={t('console.templates.name')}
        disabled={!hasText}
        bind:value={newName}
        onkeydown={onEnter(save)}
      />
      <button
        type="button"
        class="plain"
        disabled={!hasText}
        title={hasText ? undefined : t('console.templates.save_hint')}
        onclick={() => void save()}
      >
        {t('console.templates.save')}
      </button>
    </div>
  </div>
{/if}

<style>
  button {
    color: var(--color-text-normal);
    background: none;
    cursor: pointer;
  }

  .trigger {
    position: relative;
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition:
      color var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease),
      background-color var(--motion-fast) var(--ease);
  }

  .trigger:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .trigger.open {
    /* Above the backdrop, so a click on it closes the popup itself. */
    z-index: 3;
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
    border-color: var(--color-brand-primary);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  .popup {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 8px);
    left: 28px;
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
    max-width: 720px;
    padding: var(--space-12);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu),
      var(--glow-lg)
        color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent);
    transform-origin: bottom center;
  }

  .title {
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .empty,
  .error {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  .error {
    color: var(--color-feedback-error);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-height: 280px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    flex: none;
    gap: var(--space-6);
    align-items: center;
  }

  .use {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    padding: var(--space-8) var(--space-10);
    text-align: left;
    border: 0;
    border-left: 2px solid transparent;
    border-radius: var(--radius-md);
    transition: background-color var(--motion-fast) var(--ease);
  }

  .use:hover,
  .use:focus-visible {
    background: var(--color-surface-hover);
    border-left-color: var(--color-brand-primary);
    outline: none;
  }

  .name {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .text {
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    color: var(--color-text-muted);
    border: 0;
    border-radius: var(--radius-md);
  }

  .icon:hover,
  .icon:focus-visible {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .plain {
    flex: none;
    height: 34px;
    padding: 0 var(--space-12);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    transition:
      color var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease);
  }

  .plain:hover:not(:disabled) {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .plain:disabled {
    cursor: not-allowed;
    opacity: var(--opacity-disabled);
  }

  .danger {
    color: var(--color-feedback-error);
    border-color: color-mix(in srgb, var(--color-feedback-error) var(--tint-strong), transparent);
  }

  .new {
    display: flex;
    gap: var(--space-8);
    padding-top: var(--space-10);
    border-top: 1px solid var(--color-surface-line);
  }

  input {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    padding: 0 var(--space-10);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input::placeholder {
    color: var(--color-text-faint);
  }

  input:focus-visible {
    outline: none;
    border-color: var(--color-brand-primary);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
  }

  input:disabled {
    opacity: var(--opacity-disabled);
  }
</style>
