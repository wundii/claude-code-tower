<script lang="ts">
  // The mark in the footer that says there is a newer Tower. A click opens a panel above it:
  // what the release changes and how it gets onto this system (spec 0002, U2). A click next
  // to the panel or Escape close it.
  import type { TextKey, UpdateState } from './bridge';
  import type { Translate } from './i18n';
  import { openLink } from './links';
  import { MOTION_MEDIUM, pop } from './motion';

  let {
    found,
    own,
    open = $bindable(false),
    t,
  }: {
    found: Extract<UpdateState, { kind: 'available' }>;
    /** The version of this Tower. */
    own: string;
    /** The panel is shown. */
    open?: boolean;
    t: Translate;
  } = $props();

  /** How long the button says that the command was copied. */
  const COPIED_MS = 1500;

  let copied = $state(false);
  let button = $state<HTMLButtonElement>();
  let panel = $state<HTMLDivElement>();

  const install = $derived(found.install ?? null);

  $effect(() => {
    if (open) panel?.focus();
  });

  function close() {
    open = false;
    button?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;

    event.stopPropagation();
    close();
  }

  async function copy(command: string) {
    await navigator.clipboard.writeText(command);

    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<span class="anchor">
  <button
    class="mark"
    class:open
    type="button"
    aria-haspopup="dialog"
    aria-expanded={open}
    bind:this={button}
    onclick={() => (open = !open)}
  >
    <span class="dot" aria-hidden="true"></span>
    {t('footer.update_available', { version: found.version })}
  </button>

  {#if open}
    <!-- A press beside the panel is meant for the panel alone, as with a menu. -->
    <div
      class="backdrop"
      role="presentation"
      onclick={close}
      onmousedown={(event) => event.stopPropagation()}
      ondblclick={(event) => event.stopPropagation()}
    ></div>
    <div
      class="panel"
      role="dialog"
      tabindex="-1"
      aria-label={t('footer.update_title', { version: found.version })}
      bind:this={panel}
      onkeydown={onKeydown}
      transition:pop={{ duration: MOTION_MEDIUM }}
    >
      <h2>
        {t('footer.update_title', { version: found.version })}
        <span class="own">{t('footer.update_own', { version: own })}</span>
      </h2>

      {#if found.notes.length > 0}
        <section>
          <h3>{t('footer.update_news')}</h3>
          <ul class="notes">
            {#each found.notes as note, index (index)}
              <li>
                <span class="kind {note.kind}">
                  {t(`footer.update_note.${note.kind}` as TextKey)}
                </span>
                <span>{note.text}</span>
              </li>
            {/each}
          </ul>
          {#if found.moreNotes}
            <p class="more">{t('footer.update_more')}</p>
          {/if}
        </section>
      {/if}

      {#if install !== null}
        <section>
          <h3>{t('footer.update_install_title')}</h3>
          <p class="how">{t(`footer.update_install.${install.kind}` as TextKey)}</p>
          <div class="command">
            <code>{install.command}</code>
            <button type="button" class:copied onclick={() => void copy(install.command)}>
              {copied ? t('console.code.copied') : t('console.code.copy')}
            </button>
          </div>
        </section>
      {/if}

      <div class="actions">
        {#if install?.download != null}
          {@const download = install.download}
          <button type="button" class="primary" onclick={() => openLink(download)}>
            {t('footer.update_download')}
          </button>
        {/if}
        <button type="button" onclick={() => openLink(found.url)}>
          {t('footer.update_open')}
        </button>
      </div>
    </div>
  {/if}
</span>

<style>
  .anchor {
    position: relative;
    display: inline-flex;
  }

  .mark {
    --tone: var(--color-feedback-success);

    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    padding: 1px var(--space-8);
    font: inherit;
    color: var(--tone);
    cursor: pointer;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--tone) var(--tint-line), transparent);
    border-radius: var(--radius-full);
  }

  .mark:hover,
  .mark.open {
    background: color-mix(in srgb, var(--tone) var(--tint-soft), transparent);
  }

  .dot {
    width: 7px;
    height: 7px;
    background: var(--tone);
    border-radius: var(--radius-full);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--layer-menu);
  }

  .panel {
    position: absolute;
    bottom: calc(100% + 10px);
    left: 0;
    z-index: calc(var(--layer-menu) + 1);
    width: 450px;
    max-width: calc(100vw - 28px);
    padding: var(--space-16);
    font-family: var(--font-text);
    font-size: var(--font-size-md);
    line-height: 1.45;
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    outline: none;
    box-shadow: var(--shadow-menu);
  }

  h2 {
    display: flex;
    gap: var(--space-10);
    align-items: baseline;
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .own {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  section {
    padding-top: var(--space-12);
    margin-top: var(--space-12);
    border-top: 1px solid var(--color-surface-line);
  }

  h3 {
    margin: 0 0 var(--space-6);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .notes {
    max-height: 220px;
    padding: 0;
    margin: 0;
    overflow-y: auto;
    list-style: none;
  }

  .notes li {
    display: grid;
    grid-template-columns: 62px 1fr;
    gap: var(--space-10);
    padding: var(--space-4) 0;
  }

  .kind {
    --tone: var(--color-text-muted);

    align-self: start;
    padding: 0 var(--space-4);
    margin-top: var(--space-2);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--tone);
    text-align: center;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border-radius: var(--radius-sm);
  }

  .kind.feat {
    --tone: var(--color-feedback-info);
  }

  .kind.fix {
    --tone: var(--color-brand-highlight);
  }

  .more,
  .how {
    margin: var(--space-6) 0 0;
    color: var(--color-text-muted);
  }

  .how {
    margin: 0 0 var(--space-8);
  }

  .command {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-6) var(--space-6) var(--space-6) var(--space-12);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-md);
  }

  code {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    white-space: nowrap;
    user-select: text;
  }

  .actions {
    display: flex;
    gap: var(--space-8);
    margin-top: var(--space-16);
  }

  .panel button {
    padding: var(--space-6) var(--space-12);
    font: inherit;
    color: var(--color-text-normal);
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .panel button:hover {
    background: var(--color-surface-hover);
  }

  .command button {
    flex: none;
    padding: var(--space-4) var(--space-8);
    font-size: var(--font-size-sm);
  }

  .command button.copied {
    color: var(--color-feedback-success);
  }

  .panel button.primary {
    font-weight: var(--font-weight-strong);
    color: var(--color-surface-ink);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-color: transparent;
  }

  .panel button.primary:hover {
    filter: brightness(1.1);
  }
</style>
