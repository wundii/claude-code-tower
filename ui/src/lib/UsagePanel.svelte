<script lang="ts">
  // The limits of each account as two bars: the five-hour limit and the weekly limit, each
  // with how much is used and when it starts anew. A click on an account asks Claude Code
  // for its values as they are now.
  import type { AccountUsage, Limit, Locale } from './bridge';
  import type { Translate } from './i18n';
  import { resetsAt } from './usageTime';

  let {
    accounts,
    locale,
    t,
    refreshing = [],
    onRefresh = () => {},
    onRefreshAll = () => {},
  }: {
    accounts: AccountUsage[];
    locale: Locale;
    t: Translate;
    /** The accounts whose values are being asked for right now. */
    refreshing?: string[];
    /** The user wants the values of this account as they are now. */
    onRefresh?: (account: string) => void;
    /** Nothing is known yet, and the user wants the values of all accounts. */
    onRefreshAll?: () => void;
  } = $props();

  /** From here on a bar warns that the limit is close. */
  const HIGH_PERCENT = 80;

  function when(limit: Limit): string {
    return resetsAt(limit, locale);
  }

  function limits(usage: AccountUsage): { name: string; limit: Limit }[] {
    const all = [
      { name: t('usage.five_hour'), limit: usage.fiveHour },
      { name: t('usage.seven_day'), limit: usage.sevenDay },
    ];

    return all.flatMap(({ name, limit }) => (limit ? [{ name, limit }] : []));
  }
</script>

<section aria-label={t('usage.title')}>
  {#each accounts as usage (usage.account)}
    <!-- The whole block takes the click. The button in its head is the same for the keyboard
         and for screen readers, so the bars keep their own meaning. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="account"
      class:refreshing={refreshing.includes(usage.account)}
      onclick={() => onRefresh(usage.account)}
    >
      <button
        type="button"
        class="head"
        aria-label={t('usage.refresh', { account: usage.account })}
        aria-busy={refreshing.includes(usage.account)}
      >
        <span class="title">{t('usage.title')}</span>
        <span class="name">{usage.account}</span>
      </button>
      {#each limits(usage) as { name, limit } (name)}
        <div
          class="limit"
          class:high={limit.usedPercent >= HIGH_PERCENT}
          role="meter"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={limit.usedPercent}
          aria-label={t('usage.spoken', {
            limit: name,
            percent: `${limit.usedPercent}`,
            when: when(limit),
          })}
        >
          <span class="label">{name}</span>
          <span class="track"><span class="fill" style:width="{limit.usedPercent}%"></span></span>
          <span class="percent">{limit.usedPercent} %</span>
          <!-- Screen readers hear the time in the meter's label already. -->
          <span class="resets" aria-hidden="true">{t('usage.resets', { when: when(limit) })}</span>
        </div>
      {/each}
    </div>
  {:else}
    <button
      type="button"
      class="empty"
      class:refreshing={refreshing.length > 0}
      aria-busy={refreshing.length > 0}
      onclick={() => onRefreshAll()}
    >
      {t('usage.empty')}
    </button>
  {/each}
</section>

<style>
  section {
    padding: var(--space-10) var(--space-12) var(--space-12);
    border-top: 1px solid var(--color-surface-line);
  }

  button {
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .account {
    cursor: pointer;
  }

  .account + .account {
    margin-top: var(--space-12);
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
    width: 100%;
    margin-bottom: var(--space-8);
    font-size: var(--font-size-sm);
  }

  .account:hover .name {
    color: var(--color-text-normal);
  }

  /* While Claude Code is asked, the bars breathe. */
  .refreshing .track,
  .empty.refreshing {
    animation: asking var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes asking {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  .title {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .name {
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .limit {
    position: relative;
    display: grid;
    grid-template-columns: 44px 1fr 44px;
    align-items: center;
    gap: var(--space-2) var(--space-8);
    font-size: var(--font-size-sm);
  }

  .limit + .limit {
    margin-top: var(--space-8);
  }

  .label {
    color: var(--color-text-normal);
  }

  .track {
    height: 6px;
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
    box-shadow: var(--glow-sm)
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-strong), transparent);
    transition: width var(--motion-slow) var(--ease);
    animation: fill var(--motion-slow) var(--ease) both;
  }

  .high .fill {
    background: linear-gradient(90deg, var(--color-brand-primary-end), var(--color-brand-primary));
    box-shadow: var(--glow-sm)
      color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent);
  }

  @keyframes fill {
    from {
      transform: translateX(-100%);
    }
  }

  .percent {
    font-family: var(--font-code);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-strong);
    text-align: right;
  }

  .high .percent {
    color: var(--color-brand-primary-end);
  }

  /* Only shown while the pointer is on the bar's row. */
  .resets {
    position: absolute;
    right: 0;
    bottom: calc(100% + 4px);
    z-index: 5;
    padding: var(--space-4) var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-text-strong);
    white-space: nowrap;
    pointer-events: none;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-menu);
    opacity: 0;
    transform: translateY(3px);
    transition:
      opacity var(--motion-fast) var(--ease),
      transform var(--motion-fast) var(--ease);
  }

  .limit:hover .resets {
    opacity: 1;
    transform: none;
  }

  .empty {
    font-size: var(--font-size-sm);
    line-height: 1.45;
    color: var(--color-text-faint);
  }

  .empty:hover {
    color: var(--color-text-normal);
  }

  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
      animation: none;
    }

    .resets {
      transition: none;
    }

    /* Without motion the bars stay dimmed until the answer is here. */
    .refreshing .track,
    .empty.refreshing {
      opacity: var(--opacity-muted);
      animation: none;
    }
  }
</style>
