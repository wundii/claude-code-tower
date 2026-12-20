<script lang="ts">
  // The session at a glance, below the composer: its model, its permission mode, how full
  // its context is and what it has cost. What is not known yet is left out.
  import ChipMenu from './ChipMenu.svelte';
  import type { Locale, PermissionMode, SessionDetails } from './bridge';
  import type { Translate } from './i18n';
  import { modelName } from './modelName';
  import { modeName } from './permissionMode';
  import { CONTEXT_HIGH_PERCENT, contextPercent, costText } from './sessionFigures';

  let {
    details,
    locale,
    t,
    models = [],
    efforts = [],
    modes = [],
    onCommand = () => {},
    onMode = () => {},
    onContext,
  }: {
    details: SessionDetails;
    locale: Locale;
    t: Translate;
    /** The models the session can change to. Without them the choice opens in the terminal. */
    models?: string[];
    /** The levels of effort the session can change to. */
    efforts?: string[];
    /** The permission modes the session can change to. */
    modes?: PermissionMode[];
    /** Changes the session to the permission mode. */
    onMode?: (mode: PermissionMode) => void;
    /** Sends a command to the session, e.g. `/model opus`. */
    onCommand?: (command: string) => void;
    /** Shows what fills the context (spec 0040). Without it the figure is only text. */
    onContext?: () => void;
  } = $props();

  const percent = $derived(contextPercent(details));

  const tokens = $derived(
    details.contextTokens != null
      ? new Intl.NumberFormat(locale, { notation: 'compact' }).format(details.contextTokens)
      : null,
  );
  const cost = $derived(costText(details, locale));
</script>

<div class="details" role="group" aria-label={t('console.details.label')}>
  <!-- A session that has not answered yet does not know its model. -->
  {#if models.length > 0}
    <ChipMenu
      label={t('console.details.model_menu')}
      choices={models}
      nameOf={modelName}
      onPick={(model) => onCommand(`/model ${model}`)}
    >
      {details.model ? modelName(details.model) : t('console.details.model_unknown')}
    </ChipMenu>
  {:else}
    <!-- Without a list of its own the choice is Claude Code's menu, in the real terminal. -->
    <button
      type="button"
      class="model"
      class:unknown={!details.model}
      aria-label={t('console.details.model_menu')}
      title={details.model ?? t('console.details.model_menu')}
      onclick={() => onCommand('/model')}
    >
      {details.model ? modelName(details.model) : t('console.details.model_unknown')}
    </button>
  {/if}
  {#if efforts.length > 0}
    <ChipMenu
      label={t('console.details.effort_menu')}
      choices={efforts}
      onPick={(effort) => onCommand(`/effort ${effort}`)}
    >
      {t('console.details.effort')}
    </ChipMenu>
  {/if}
  {#if modes.length > 0}
    <!-- A session whose process has not said its mode yet can still be put into one. -->
    <ChipMenu
      label={t('console.details.mode_menu')}
      choices={modes}
      nameOf={(mode) => modeName(mode as PermissionMode, t)}
      onPick={(mode) => onMode(mode as PermissionMode)}
    >
      {details.permissionMode
        ? modeName(details.permissionMode, t)
        : t('console.details.mode_unknown')}
    </ChipMenu>
  {:else if details.permissionMode}
    <span class="mode">{modeName(details.permissionMode, t)}</span>
  {/if}
  {#if percent !== null}
    {#if onContext}
      <button
        type="button"
        class="context opens"
        class:high={percent >= CONTEXT_HIGH_PERCENT}
        title={t('context.open')}
        onclick={onContext}
      >
        <span class="track" aria-hidden="true">
          <span class="fill" style:width="{percent}%"></span>
        </span>
        {t('console.details.context', { percent: `${percent}` })}
      </button>
    {:else}
      <span class="context" class:high={percent >= CONTEXT_HIGH_PERCENT}>
        <span class="track" aria-hidden="true">
          <span class="fill" style:width="{percent}%"></span>
        </span>
        {t('console.details.context', { percent: `${percent}` })}
      </span>
    {/if}
    {#if percent >= CONTEXT_HIGH_PERCENT}
      <button
        type="button"
        class="compact"
        aria-label={t('console.details.compact_label')}
        title={t('console.details.compact_label')}
        onclick={() => onCommand('/compact')}
      >
        {t('console.details.compact')}
      </button>
    {/if}
  {:else if tokens !== null}
    {#if onContext}
      <button type="button" class="context opens" title={t('context.open')} onclick={onContext}>
        {t('console.details.tokens', { tokens })}
      </button>
    {:else}
      <span class="context">
        {t('console.details.tokens', { tokens })}
      </span>
    {/if}
  {/if}
  {#if cost !== null}
    <!-- Only the amount: the bar has to fit beside the buttons. -->
    <span
      class="cost"
      aria-label={t('console.details.cost', { amount: cost })}
      title={t('console.details.cost', { amount: cost })}
    >
      {cost}
    </span>
  {/if}
</div>

<style>
  .details {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-12);
    min-width: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .model {
    padding: 1px var(--space-8);
    font: inherit;
    background: none;
    cursor: pointer;
    color: var(--color-brand-secondary-end);
    border: 1px solid
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-selected), transparent);
    border-radius: var(--radius-full);
  }

  .model.unknown {
    color: var(--color-text-muted);
    border-color: var(--color-surface-line-strong);
  }

  .context {
    display: flex;
    align-items: center;
    gap: var(--space-8);
  }

  /* A button that looks like the figure it is: only the pointer and a light behind it say
     that it opens the context (spec 0040, KO1). */
  .context.opens {
    margin: -2px -6px;
    padding: var(--space-2) var(--space-6);
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .context.opens:hover,
  .context.opens:focus-visible {
    background: var(--color-surface-line);
  }

  .track {
    width: 48px;
    height: 5px;
    overflow: hidden;
    background: var(--color-surface-line);
    border-radius: var(--radius-sm);
  }

  .fill {
    display: block;
    height: 100%;
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary-end),
      var(--color-brand-secondary)
    );
    border-radius: var(--radius-sm);
    transition: width var(--motion-slow) var(--ease);
  }

  .compact {
    padding: 1px var(--space-8);
    font: inherit;
    color: var(--color-signal-your-turn);
    background: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-hover), transparent);
    border: 1px solid
      color-mix(in srgb, var(--color-signal-your-turn) var(--tint-line), transparent);
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .compact:hover {
    background: color-mix(in srgb, var(--color-signal-your-turn) var(--tint-selected), transparent);
  }

  .context.high {
    color: var(--color-signal-your-turn);
  }

  .high .fill {
    background: var(--color-signal-your-turn);
  }

  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
    }
  }
</style>
