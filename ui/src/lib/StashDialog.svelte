<script lang="ts">
  // The stashes of a project: the list on the left, what the selected one contains on the
  // right. Tower only shows them; it never changes a stash.
  import type { Locale } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import DiffBlock from './DiffBlock.svelte';
  import type { Translate } from './i18n';
  import type { StashesState } from './stashes.svelte';

  let {
    stashes,
    locale,
    t,
  }: {
    stashes: StashesState;
    locale: Locale;
    t: Translate;
  } = $props();

  const title = $derived(t('stashes.title', { name: stashes.project?.name ?? '' }));
  const madeFormat = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );

  let closeButton = $state<HTMLButtonElement>();

  $effect(() => closeButton?.focus());

  function made(seconds: number): string {
    return madeFormat.format(new Date(seconds * 1000));
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape') stashes.close();
  }}
/>

<div
  class="backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) stashes.close();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button
        type="button"
        class="close"
        bind:this={closeButton}
        title={t('dialog.close')}
        aria-label={t('dialog.close')}
        onclick={() => stashes.close()}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </button>
    </header>

    {#if stashes.loaded && stashes.list.length === 0}
      <p class="note">{t('stashes.empty')}</p>
    {:else}
      <div class="columns">
        <ul>
          {#each stashes.list as stash (stash.index)}
            <li>
              <button
                type="button"
                class="stash"
                aria-current={stash.index === stashes.selectedIndex}
                onclick={() => void stashes.select(stash.index)}
              >
                <span class="message">{stash.message}</span>
                <span class="facts">
                  {#if stash.branch}
                    <span class="branch">{t('stashes.branch', { branch: stash.branch })}</span>
                  {/if}
                  <span>{made(stash.createdSeconds)}</span>
                </span>
                {#if stash.origin}
                  <span class="origin">
                    {t('stashes.origin', {
                      title: stash.origin.sessionTitle ?? t('sessions.untitled'),
                    })}
                  </span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>

        <div class="content">
          {#if stashes.content === null}
            <p class="note">{t('stashes.unknown')}</p>
          {:else if stashes.content !== undefined}
            {#if stashes.content.diff !== ''}
              <CodeBlock code={stashes.content.diff} language="diff" flush {t}>
                <!-- Another stash starts anew, with none of its files seen yet. -->
                {#key stashes.content}
                  <DiffBlock diff={stashes.content.diff} lazy {t} />
                {/key}
              </CodeBlock>
            {/if}
            {#if stashes.content.shortened}
              <p class="note">{t('stashes.shortened')}</p>
            {/if}
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--color-surface-ink) 70%, transparent);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    width: min(1100px, calc(100vw - 48px));
    height: min(720px, calc(100vh - 48px));
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-brand-secondary) 35%, transparent),
      0 24px 60px rgb(0 0 0 / 60%),
      0 0 30px color-mix(in srgb, var(--color-brand-secondary) 25%, transparent);
    animation: arrive 240ms ease-out both;
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--color-surface-line);
  }

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--color-text-strong);
  }

  .close {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    color: var(--color-text-muted);
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
  }

  .close:hover {
    color: var(--color-text-strong);
    border-color: var(--color-surface-line-strong);
  }

  .columns {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  ul {
    flex: 0 0 300px;
    margin: 0;
    padding: 8px;
    overflow-y: auto;
    list-style: none;
    border-right: 1px solid var(--color-surface-line);
  }

  .stash {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    padding: 9px 10px;
    text-align: left;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
    transition:
      background 160ms ease,
      border-color 160ms ease;
  }

  .stash:hover {
    background: var(--color-surface-hover);
  }

  .stash[aria-current='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) 16%, transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) 55%, transparent);
  }

  .message {
    font-weight: 600;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: 12px;
    color: var(--color-text-faint);
  }

  .origin {
    font-size: 11.5px;
    color: var(--color-signal-background);
  }

  .branch {
    font-family: var(--font-code);
    color: var(--color-brand-secondary-end);
  }

  .content {
    flex: 1;
    min-width: 0;
    padding: 12px;
    overflow: auto;
  }

  .note {
    margin: 12px 16px;
    color: var(--color-text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog {
      animation: none;
    }
  }
</style>
