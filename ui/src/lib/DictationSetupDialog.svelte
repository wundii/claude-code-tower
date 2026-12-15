<script lang="ts">
  // The dialog that sets up dictation (spec 0022, E1 to E4): what has to be installed, the
  // speech model, what the recognition runs on, and when the model leaves the memory.
  import type { Locale, Release, TextKey } from './bridge';
  import {
    MODEL_HINTS,
    LANGUAGES,
    RELEASES,
    setupProblemText,
    type DictationSetupState,
  } from './dictationSetup.svelte';
  import { shortcutOf, shortcutText, type ShortcutRefusal } from './dictationKey.svelte';
  import type { Translate } from './i18n';
  import SelectMenu from './SelectMenu.svelte';

  let { state: dictation, t }: { state: DictationSetupState; t: Translate } = $props();

  /** How long the button says that the command was copied. */
  const COPIED_MS = 1500;

  let copied = $state(false);
  /** The next key that is pressed becomes the one to dictate with. */
  let taking = $state(false);
  let refusal = $state<ShortcutRefusal | null>(null);
  let dialog = $state<HTMLDivElement>();

  const setup = $derived(dictation.setup);
  const anyModel = $derived(setup?.models.some((choice) => choice.there) ?? false);

  $effect(() => dialog?.focus());

  function onKeyPressed(event: KeyboardEvent) {
    if (!taking) return;

    // Whatever the key does elsewhere, here it is only looked at.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.key === 'Escape') {
      taking = false;
      return;
    }

    const shortcut = shortcutOf(event);
    if (shortcut === null) return;

    refusal = dictation.key.choose(shortcut);
    if (refusal === null) taking = false;
  }

  function resetKey() {
    refusal = null;
    dictation.key.reset();
  }

  async function copy(command: string) {
    await navigator.clipboard.writeText(command);

    copied = true;
    setTimeout(() => (copied = false), COPIED_MS);
  }
</script>

<!-- Back from the terminal, what was installed there counts. -->
<svelte:window
  onfocus={() => void dictation.check()}
  onkeydown={(event) => {
    if (event.key === 'Escape') dictation.close();
  }}
/>

<!-- A click on the dimmed window around the dialog closes it, like Escape. -->
<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) dictation.close();
  }}
>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="dictation-title"
    tabindex="-1"
    bind:this={dialog}
  >
    <div class="head">
      <h2 id="dictation-title">{t('dictation.setup.title')}</h2>
      <button
        class="close"
        type="button"
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => dictation.close()}
      >
        ×
      </button>
    </div>
    <p class="hint">
      {t('dictation.setup.intro', { key: shortcutText(t, dictation.key.shortcut) })}
    </p>

    {#if setup}
      {#if setup.notOffered.length > 0}
        <p class="missing">
          {t('dictation.setup.not_offered', { packages: setup.notOffered.join(', ') })}
        </p>
      {/if}
      {#if setup.install != null}
        {@const command = setup.install}
        <section class="missing">
          <p>{t('dictation.setup.install')}</p>
          <div class="command">
            <code>{command}</code>
            <button class="action" class:copied type="button" onclick={() => void copy(command)}>
              {copied ? t('console.code.copied') : t('console.code.copy')}
            </button>
          </div>
        </section>
      {/if}

      <div class="models" role="radiogroup" aria-labelledby="dictation-models">
        <h3 id="dictation-models">{t('dictation.setup.model')}</h3>
        {#each setup.models as choice (choice.model)}
          {@const loading = dictation.loading === choice.model}
          <div class="model">
            <label>
              <input
                type="radio"
                name="speech-model"
                aria-label={choice.name}
                checked={choice.chosen && choice.there}
                disabled={!choice.there}
                onchange={() => void dictation.chooseModel(choice.model)}
              />
              <span class="what">
                <span class="name">{choice.name}</span>
                {#if loading}
                  <span class="about" role="status">
                    {dictation.percent < 100
                      ? t('dictation.setup.model_loading', { percent: String(dictation.percent) })
                      : t('dictation.setup.model_checking')}
                  </span>
                {:else}
                  <span class="about">
                    {t(MODEL_HINTS[choice.model], { size: String(choice.megabytes) })}
                    {#if choice.there}
                      · <span class="there">{t('dictation.setup.model_installed')}</span>
                    {/if}
                  </span>
                {/if}
              </span>
            </label>
            {#if loading}
              <button class="action" type="button" onclick={() => void dictation.cancelModel()}>
                {t('dialog.cancel')}
              </button>
            {:else if choice.there}
              <button
                class="action"
                type="button"
                aria-label={t('dictation.setup.model_remove_label', { name: choice.name })}
                onclick={() => void dictation.removeModel(choice.model)}
              >
                {t('dictation.setup.model_remove')}
              </button>
            {:else}
              <button
                class="action"
                class:primary={!anyModel && choice.chosen}
                type="button"
                aria-label={t('dictation.setup.model_load_label', { name: choice.name })}
                disabled={dictation.loading !== null}
                onclick={() => void dictation.loadModel(choice.model)}
              >
                {t('dictation.setup.model_load')}
              </button>
            {/if}
          </div>
          {#if loading}
            <progress max="100" value={dictation.percent} aria-label={choice.name}></progress>
          {/if}
        {/each}
      </div>

      <section class="row">
        <div class="what">
          <h3>{t('dictation.setup.key_title')}</h3>
          {#if refusal !== null}
            <p class="error" role="alert">{t(`dictation.setup.key_refused.${refusal}`)}</p>
          {:else}
            <p>{t(taking ? 'dictation.setup.key_waiting' : 'dictation.setup.key_hint')}</p>
          {/if}
        </div>
        <div class="keys">
          {#if !dictation.key.usual && !taking}
            <button class="action" type="button" onclick={resetKey}>
              {t('dictation.setup.key_reset')}
            </button>
          {/if}
          <button
            class="action"
            class:taking
            type="button"
            aria-label={t('dictation.setup.key_change', {
              key: shortcutText(t, dictation.key.shortcut),
            })}
            onclick={(event) => {
              // Not every window gives a clicked button the keyboard.
              event.currentTarget.focus();
              taking = true;
              refusal = null;
            }}
            onkeydown={onKeyPressed}
            onblur={() => {
              taking = false;
              refusal = null;
            }}
          >
            {taking ? t('dictation.setup.key_press') : shortcutText(t, dictation.key.shortcut)}
          </button>
        </div>
      </section>

      <section class="row">
        <div class="what">
          <h3>{t('dictation.setup.language_title')}</h3>
          <p>{t('dictation.setup.language_hint')}</p>
        </div>
        <SelectMenu
          label={t('dictation.setup.language_title')}
          options={LANGUAGES.map(({ language, label }) => ({ value: language, label: t(label) }))}
          value={setup.language}
          onPick={(language) => void dictation.setLanguage(language as Locale)}
          opens="up"
        />
      </section>

      <label class="row switch">
        <span class="what">
          <span class="title">{t('dictation.setup.send_title')}</span>
          <span class="about" id="dictation-send-hint">
            {t('dictation.setup.send_hint', { word: setup.sendWord })}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={t('dictation.setup.send_title')}
          aria-describedby="dictation-send-hint"
          checked={dictation.sending.atOnce}
          onchange={() => dictation.sending.toggle()}
        />
      </label>

      <section class="row">
        <div class="what">
          <h3>{t('dictation.setup.device_title')}</h3>
          <p>{t(`dictation.setup.device.${setup.device ?? 'unknown'}` as TextKey)}</p>
        </div>
      </section>

      <section class="row">
        <div class="what">
          <h3>{t('dictation.setup.release_title')}</h3>
          <p>{t('dictation.setup.release_hint')}</p>
        </div>
        <SelectMenu
          label={t('dictation.setup.release_title')}
          options={RELEASES.map(({ release, label }) => ({ value: release, label: t(label) }))}
          value={setup.release}
          onPick={(release) => void dictation.setRelease(release as Release)}
          opens="up"
        />
      </section>

      {#if setup.npuUnused}
        <p class="hint">{t('dictation.setup.npu_unused')}</p>
      {/if}
    {/if}

    {#if dictation.problem}
      <p class="error" role="alert">{setupProblemText(t, dictation.problem)}</p>
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(560px, 100%);
    max-height: min(640px, 100%);
    padding: 18px;
    overflow-y: auto;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    outline: none;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 35%, transparent),
      0 24px 60px color-mix(in srgb, var(--color-surface-ink) 60%, transparent),
      0 0 30px color-mix(in srgb, var(--color-brand-primary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  .head,
  .row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 18px;
    font-style: italic;
    font-weight: 800;
    color: var(--color-text-strong);
  }

  h3,
  .title {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  .row,
  .models,
  .missing {
    padding: 10px 13px;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line);
    border-radius: 10px;
  }

  .missing {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-color: color-mix(in srgb, var(--color-brand-highlight) 55%, transparent);
  }

  .what {
    min-width: 0;
  }

  .models {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .model {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .model label {
    display: flex;
    flex: 1;
    gap: 10px;
    align-items: center;
    min-width: 0;
    cursor: pointer;
  }

  .model label:has(input:disabled) {
    cursor: default;
  }

  .switch {
    cursor: pointer;
  }

  .switch .what,
  .model .what {
    display: flex;
    flex-direction: column;
  }

  .name {
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-strong);
  }

  .about {
    font-size: 12px;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  .switch .about {
    font-size: 13px;
  }

  .there {
    color: var(--color-feedback-success);
  }

  /* The window draws its own marks in the light colours of the system. */
  input {
    flex: none;
    width: 16px;
    height: 16px;
    margin: 0;
    appearance: none;
    cursor: inherit;
    border: 2px solid var(--color-surface-line-strong);
    border-radius: 50%;
  }

  input:checked {
    background: radial-gradient(circle, var(--color-brand-primary) 45%, transparent 52%);
    border-color: var(--color-brand-primary);
  }

  input:disabled {
    opacity: 0.45;
  }

  .switch input {
    position: relative;
    width: 36px;
    height: 20px;
    border-radius: 10px;
  }

  .switch input::after {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    content: '';
    background: var(--color-text-muted);
    border-radius: 50%;
    transition: transform 140ms ease-out;
  }

  .switch input:checked {
    background: var(--color-brand-primary);
  }

  .switch input:checked::after {
    background: var(--color-surface-ink);
    transform: translateX(16px);
  }

  .command {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px 6px 6px 11px;
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line);
    border-radius: 7px;
  }

  code {
    flex: 1;
    min-width: 0;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    user-select: text;
  }

  button {
    color: inherit;
    cursor: pointer;
    background: none;
    border: none;
  }

  .close {
    flex: none;
    width: 28px;
    height: 28px;
    font-size: 18px;
    line-height: 1;
    color: var(--color-text-muted);
    border-radius: 7px;
  }

  .close:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-raised);
  }

  .action {
    flex: none;
    min-height: 32px;
    padding: 0 13px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 8px;
  }

  .action:hover {
    border-color: var(--color-brand-secondary);
  }

  .keys {
    display: flex;
    flex: none;
    gap: 8px;
  }

  .action.taking {
    color: var(--color-text-muted);
    border-color: var(--color-brand-primary);
  }

  .action.copied {
    color: var(--color-feedback-success);
  }

  .action.primary {
    color: var(--color-surface-ink);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-color: transparent;
  }

  .action:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  .action.primary:hover {
    filter: brightness(1.1);
  }

  progress {
    flex: none;
    width: 100%;
    height: 6px;
    overflow: hidden;
    appearance: none;
    background: var(--color-surface-raised);
    border: none;
    border-radius: 3px;
  }

  progress::-webkit-progress-bar {
    background: var(--color-surface-raised);
  }

  progress::-webkit-progress-value {
    background: var(--color-brand-primary);
  }

  .error {
    color: var(--color-feedback-error);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }

    .switch input::after {
      transition: none;
    }
  }
</style>
