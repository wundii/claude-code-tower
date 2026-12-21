<script lang="ts">
  // A small button that opens the user's templates. The popup lies above the nearest
  // positioned element around the button, which is the composer. A click on a template hands
  // it to `onPick`; each can be renamed and deleted, and the text of the field can be kept as
  // a new one. Escape or a click next to the popup close it.
  import Button from './Button.svelte';
  import TextField from './TextField.svelte';
  import type { Template, TemplateError } from './bridge';
  import { templateErrorText, type ComposerState } from './composer.svelte';
  import type { Translate } from './i18n';
  import MenuItem from './MenuItem.svelte';
  import MenuPanel from './MenuPanel.svelte';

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
</script>

<Button
  icon
  label={t('console.templates.open')}
  aria-haspopup="dialog"
  aria-expanded={open}
  data-opens="up"
  onclick={() => (open ? close() : show())}
>
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M4 2.5h5.5L12 5v8.5H4z" stroke="currentColor" stroke-width="1.4" />
    <path d="M6 7.5h4M6 9.5h4M6 11.5h2.5" stroke="currentColor" stroke-width="1.2" />
  </svg>
</Button>

{#if open}
  <div class="backdrop" role="presentation" onclick={close}></div>
  <MenuPanel
    class="templates-popup"
    from="bottom"
    roomy
    role="dialog"
    tabindex={-1}
    aria-label={t('console.templates.open')}
    bind:element={popup}
    onkeydown={onKeydown}
  >
    <div class="title" aria-hidden="true">{t('console.templates.open')}</div>
    {#if composer.templates.length === 0}
      <p class="empty">{t('console.templates.empty')}</p>
    {:else}
      <ul>
        {#each composer.templates as template (template.name)}
          <li>
            {#if renaming === template.name}
              <TextField
                class="name-field"
                size="sm"
                aria-label={t('console.templates.new_name', { name: template.name })}
                bind:value={renamed}
                onkeydown={onEnter(rename)}
              />
              <Button size="sm" onclick={() => void rename()}>
                {t('console.templates.rename_done')}
              </Button>
            {:else}
              <MenuItem
                class="use"
                title={t('console.templates.use', { name: template.name })}
                onclick={() => pick(template)}
              >
                {template.name}
                {#snippet note()}{template.text}{/snippet}
              </MenuItem>
              {#if removing === template.name}
                <Button variant="danger" size="sm" onclick={() => void remove(template)}>
                  {t('console.templates.remove', { name: template.name })}
                </Button>
              {:else}
                <Button
                  variant="quiet"
                  size="sm"
                  icon
                  label={t('console.templates.rename', { name: template.name })}
                  onclick={() => startRename(template)}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.5 11.5l.6-2.6 6-6 2 2-6 6z"
                      stroke="currentColor"
                      stroke-width="1.2"
                    />
                  </svg>
                </Button>
                <Button
                  variant="quiet"
                  size="sm"
                  icon
                  label={t('console.templates.remove', { name: template.name })}
                  onclick={() => void remove(template)}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.5 4h9M5.5 4V2.5h3V4M3.8 4l.6 7.5h5.2l.6-7.5"
                      stroke="currentColor"
                      stroke-width="1.2"
                    />
                  </svg>
                </Button>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if error !== null}
      <p class="error" role="alert">{templateErrorText(t, error)}</p>
    {/if}

    <hr />
    <div class="new">
      <TextField
        class="name-field"
        size="lg"
        placeholder={t('console.templates.name')}
        aria-label={t('console.templates.name')}
        disabled={!hasText}
        bind:value={newName}
        onkeydown={onEnter(save)}
      />
      <Button
        size="lg"
        disabled={!hasText}
        title={hasText ? undefined : t('console.templates.save_hint')}
        onclick={() => void save()}
      >
        {t('console.templates.save')}
      </Button>
    </div>
  </MenuPanel>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  /* Above the composer. The panel is not an element of this component. */
  :global(.templates-popup) {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 8px);
    left: 28px;
    z-index: 4;
    max-width: 720px;
  }

  .title {
    padding: 0 var(--space-10);
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .empty,
  .error {
    margin: 0;
    padding: 0 var(--space-10);
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  .error {
    color: var(--color-feedback-error);
  }

  /* The templates scroll for themselves, so the form below them stays where it is. */
  ul {
    display: flex;
    flex: none;
    flex-direction: column;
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
    padding-right: var(--space-6);
  }

  li + li {
    margin-top: var(--space-2);
  }

  /* The whole row is one: the shimmer also shows with the pointer or the keyboard on the pencil
     or the bin, so the row it belongs to is never in doubt. */
  li {
    border-radius: var(--radius-sm);
  }

  li:hover,
  li:focus-within {
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-soft), transparent),
      transparent
    );
  }

  li :global(.use),
  li :global(.use:hover),
  li :global(.use:focus-visible) {
    background: none;
  }

  /* The row leaves room for the buttons next to it. */
  li :global(.use) {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  /* In one line with the text of the rows. */
  .new {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    margin: var(--space-4) var(--space-10) 0;
  }

  :global(.templates-popup .name-field) {
    flex: 1;
    min-width: 0;
  }
</style>
