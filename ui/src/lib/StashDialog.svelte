<script lang="ts">
  // The stashes of a project: the list on the left, what the selected one contains on the
  // right. Tower only shows them; it never changes a stash.
  import type { Locale } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import DialogFrame from './DialogFrame.svelte';
  import { DialogSplit, keptDialogLayout } from './dialogLayout.svelte';
  import DiffBlock from './DiffBlock.svelte';
  import type { Translate } from './i18n';
  import SplitPane from './SplitPane.svelte';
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

  const split = new DialogSplit('stashes', 0.32, keptDialogLayout());

  function made(seconds: number): string {
    return madeFormat.format(new Date(seconds * 1000));
  }
</script>

<DialogFrame name="stashes" step="xl" {title} {t} onClose={() => stashes.close()}>
  {#if stashes.loaded && stashes.list.length === 0}
    <p class="note">{t('stashes.empty')}</p>
  {:else}
    <SplitPane {split} label={t('dialog.split')}>
      {#snippet first()}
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
      {/snippet}

      {#snippet second()}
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
      {/snippet}
    </SplitPane>
  {/if}
</DialogFrame>

<style>
  ul {
    flex: 1;
    margin: 0;
    padding: var(--space-8);
    overflow-y: auto;
    list-style: none;
  }

  .stash {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-8) var(--space-10);
    text-align: left;
    color: var(--color-text-normal);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease);
  }

  .stash:hover {
    background: var(--color-surface-hover);
  }

  .stash[aria-current='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
    border-color: color-mix(in srgb, var(--color-brand-secondary) var(--tint-strong), transparent);
  }

  .message {
    font-weight: var(--font-weight-strong);
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-10);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .origin {
    font-size: var(--font-size-sm);
    color: var(--color-signal-background);
  }

  .branch {
    font-family: var(--font-code);
    color: var(--color-brand-secondary-end);
  }

  .content {
    flex: 1;
    min-width: 0;
    padding: var(--space-12);
    overflow: auto;
  }

  .note {
    margin: var(--space-12) var(--space-16);
    color: var(--color-text-muted);
  }
</style>
