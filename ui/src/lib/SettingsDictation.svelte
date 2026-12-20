<script lang="ts">
  // Dictation (spec 0022, E1 to E4): what has to be installed, the key, the speech model,
  // what the recognition runs on, and when the model leaves the memory.
  import type { Release, TextKey } from './bridge';
  import {
    LANGUAGES,
    MODEL_HINTS,
    RELEASES,
    setupProblemText,
    type DictationSetupState,
  } from './dictationSetup.svelte';
  import { shortcutOf, shortcutText, type ShortcutRefusal } from './dictationKey.svelte';
  import type { Translate } from './i18n';
  import Segments from './Segments.svelte';
  import SelectMenu from './SelectMenu.svelte';
  import SettingRow from './SettingRow.svelte';
  import type { SettingId } from './settingsIndex';
  import Switch from './Switch.svelte';

  let {
    state: dictation,
    shows = () => true,
    query = '',
    t,
  }: {
    state: DictationSetupState;
    /** Which settings the search leaves. */
    shows?: (id: SettingId) => boolean;
    query?: string;
    t: Translate;
  } = $props();

  /** How long the button says that the command was copied. */
  const COPIED_MS = 1500;

  let copied = $state(false);
  /** The next key that is pressed becomes the one to dictate with. */
  let taking = $state(false);
  let refusal = $state<ShortcutRefusal | null>(null);

  const setup = $derived(dictation.setup);
  const anyModel = $derived(setup?.models.some((choice) => choice.there) ?? false);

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
<svelte:window onfocus={() => void dictation.check()} />

{#if query === ''}
  <p class="intro">
    {t('dictation.setup.intro', { key: shortcutText(t, dictation.key.shortcut) })}
  </p>
{/if}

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
        <button class="view-button" class:copied type="button" onclick={() => void copy(command)}>
          {copied ? t('console.code.copied') : t('console.code.copy')}
        </button>
      </div>
    </section>
  {/if}

  {#if shows('key')}
    <SettingRow
      title={t('dictation.setup.key_title')}
      hint={refusal !== null
        ? undefined
        : t(taking ? 'dictation.setup.key_waiting' : 'dictation.setup.key_hint')}
      {query}
    >
      {#if !dictation.key.usual && !taking}
        <button class="view-button" type="button" onclick={resetKey}>
          {t('dictation.setup.key_reset')}
        </button>
      {/if}
      <button
        class="view-button key"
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
    </SettingRow>
    {#if refusal !== null}
      <p class="error" role="alert">{t(`dictation.setup.key_refused.${refusal}`)}</p>
    {/if}
  {/if}

  {#if shows('send')}
    <SettingRow
      title={t('dictation.setup.send_title')}
      hint={t('dictation.setup.send_hint', { word: setup.sendWord })}
      {query}
    >
      <Switch
        label={t('dictation.setup.send_title')}
        on={dictation.sending.atOnce}
        onToggle={() => dictation.sending.toggle()}
      />
    </SettingRow>
  {/if}

  {#if shows('language')}
    <SettingRow
      title={t('dictation.setup.language_title')}
      hint={t('dictation.setup.language_hint')}
      {query}
    >
      <Segments
        label={t('dictation.setup.language_title')}
        options={LANGUAGES.map(({ language, label }) => ({ value: language, label: t(label) }))}
        value={setup.language}
        onPick={(language) => void dictation.setLanguage(language)}
      />
    </SettingRow>
  {/if}

  {#if shows('model')}
    <SettingRow title={t('dictation.setup.model')} tall {query}>
      <div class="models" role="radiogroup" aria-label={t('dictation.setup.model')}>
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
              <span class="name">
                {choice.name}
                {#if loading}
                  <small role="status">
                    {dictation.percent < 100
                      ? t('dictation.setup.model_loading', { percent: String(dictation.percent) })
                      : t('dictation.setup.model_checking')}
                  </small>
                {:else}
                  <small>
                    {t(MODEL_HINTS[choice.model], { size: String(choice.megabytes) })}
                    {#if choice.there}
                      · <span class="there">{t('dictation.setup.model_installed')}</span>
                    {/if}
                  </small>
                {/if}
              </span>
            </label>
            {#if loading}
              <button
                class="view-button"
                type="button"
                onclick={() => void dictation.cancelModel()}
              >
                {t('dialog.cancel')}
              </button>
            {:else if choice.there}
              <button
                class="view-button"
                type="button"
                aria-label={t('dictation.setup.model_remove_label', { name: choice.name })}
                onclick={() => void dictation.removeModel(choice.model)}
              >
                {t('dictation.setup.model_remove')}
              </button>
            {:else}
              <button
                class="view-button"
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
    </SettingRow>
  {/if}

  {#if shows('release')}
    <SettingRow
      title={t('dictation.setup.release_title')}
      hint={t('dictation.setup.release_hint')}
      {query}
    >
      <SelectMenu
        label={t('dictation.setup.release_title')}
        options={RELEASES.map(({ release, label }) => ({ value: release, label: t(label) }))}
        value={setup.release}
        onPick={(release) => void dictation.setRelease(release as Release)}
        opens="up"
      />
    </SettingRow>
  {/if}

  {#if shows('device')}
    <SettingRow
      title={t('dictation.setup.device_title')}
      hint={setup.npuUnused ? t('dictation.setup.npu_unused') : undefined}
      {query}
    >
      <span class="device">
        {t(`dictation.setup.device.${setup.device ?? 'unknown'}` as TextKey)}
      </span>
    </SettingRow>
  {/if}
{/if}

{#if dictation.problem}
  <p class="error" role="alert">{setupProblemText(t, dictation.problem)}</p>
{/if}

<style>
  p {
    margin: 0;
    font-size: var(--font-size-md);
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  .intro {
    margin-bottom: var(--space-4);
  }

  .missing {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    margin: var(--space-10) 0 var(--space-4);
    padding: var(--space-10) var(--space-12);
    background: var(--color-surface-raised);
    border: 1px solid
      color-mix(in srgb, var(--color-brand-highlight) var(--tint-strong), transparent);
    border-radius: var(--radius-lg);
  }

  .command {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-6) var(--space-6) var(--space-6) var(--space-12);
    background: var(--color-surface-ink);
    border-radius: var(--radius-md);
  }

  code {
    flex: 1;
    min-width: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
    user-select: text;
  }

  .copied {
    color: var(--color-feedback-success);
  }

  .key {
    font-family: var(--font-code);
  }

  .key.taking {
    color: var(--color-signal-your-turn);
    border-color: var(--color-signal-your-turn);
  }

  .models {
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
  }

  .model {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    justify-content: space-between;
  }

  label {
    display: flex;
    flex: 1;
    gap: var(--space-10);
    align-items: center;
    min-width: 0;
    cursor: pointer;
  }

  label:has(input:disabled) {
    cursor: default;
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
    border-radius: var(--radius-full);
  }

  input:checked {
    background: radial-gradient(circle, var(--color-brand-primary) 45%, transparent 52%);
    border-color: var(--color-brand-primary);
  }

  input:disabled {
    opacity: var(--opacity-disabled);
  }

  .name {
    min-width: 0;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  small {
    display: block;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-normal);
    color: var(--color-text-muted);
  }

  .there {
    color: var(--color-feedback-success);
  }

  .primary {
    color: var(--color-surface-ink);
    font-weight: var(--font-weight-strong);
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
    border-color: transparent;
  }

  .device {
    font-size: var(--font-size-md);
    color: var(--color-text-normal);
  }

  progress {
    flex: none;
    width: 100%;
    height: 6px;
    overflow: hidden;
    appearance: none;
    background: var(--color-surface-raised);
    border: none;
    border-radius: var(--radius-sm);
  }

  progress::-webkit-progress-bar {
    background: var(--color-surface-raised);
  }

  progress::-webkit-progress-value {
    background: var(--color-brand-primary);
  }

  .error {
    padding: var(--space-8) 0;
    color: var(--color-feedback-error);
  }
</style>
