<script lang="ts">
  // The commands of a session as one of its views (spec 0019, B1 to B4): on the left every
  // tool call in its order, on the right the picked one in full.
  import type { Locale } from './bridge';
  import type { Translate } from './i18n';
  import type { SessionsState } from './sessions.svelte';
  import ToolCallView from './ToolCallView.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    sessions,
    locale = 'de',
    t,
    onOpenFile,
    listWidth = new ViewListWidthState(),
  }: {
    sessions: SessionsState;
    /** For numbers and durations. */
    locale?: Locale;
    t: Translate;
    /** Shows a file a call names. */
    onOpenFile?: (path: string) => void;
    /** How wide the list is; shared by the views of a session. */
    listWidth?: ViewListWidthState;
  } = $props();

  let columns = $state<HTMLDivElement>();

  const calls = $derived(
    sessions.conversation.flatMap((entry) => (entry.kind === 'tool' ? [entry] : [])),
  );

  let list = $state<HTMLOListElement>();

  // The picked call stays in sight, also when the user steps to it from the detail.
  $effect(() => {
    void sessions.toolCallId;
    list?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

<section class="view" aria-label={t('views.commands')}>
  {#if calls.length === 0}
    <p class="view-note">{t('views.commands_empty')}</p>
  {:else}
    <div class="view-columns" bind:this={columns}>
      <ol class="view-list" style:width="{listWidth.width}px" bind:this={list}>
        {#each calls as call, index (call.id)}
          <li>
            <button
              type="button"
              class="view-row"
              class:failed={call.outcome === 'failed'}
              title={call.summary}
              aria-current={call.id === sessions.toolCallId}
              onclick={() => sessions.showToolCall(call.id)}
            >
              <span class="number">{index + 1}</span>
              <span class="view-pill">{call.name}</span>
              <span class="grow summary">{call.summary}</span>
              {#if call.outcome === 'running'}
                <span class="running">{t('console.tool.running')}</span>
              {:else if call.outcome === 'failed'}
                <span class="view-failed">{t('console.tool.failed')}</span>
              {/if}
            </button>
          </li>
        {/each}
      </ol>

      <Splitter
        width={listWidth.width}
        min={VIEW_LIST_MIN}
        max={VIEW_LIST_MAX}
        label={t('views.resize')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(width) => listWidth.resize(width)}
      />

      <div class="view-detail">
        {#if sessions.toolCallId !== null}
          <ToolCallView {sessions} {locale} {t} {onOpenFile} />
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .number {
    flex: none;
    width: 22px;
    font-size: 11px;
    color: var(--color-text-faint);
    text-align: right;
  }

  .failed .summary {
    color: var(--color-text-muted);
  }

  .running {
    flex: none;
    font-size: 11px;
    color: var(--color-signal-working);
  }
</style>
