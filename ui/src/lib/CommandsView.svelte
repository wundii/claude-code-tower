<script lang="ts">
  // The commands of a session as one of its views (spec 0019, B1 to B4): on the left every
  // tool call in its order, on the right the picked one in full.
  import Badge from './Badge.svelte';
  import type { Locale } from './bridge';
  import type { Translate } from './i18n';
  import type { SessionsState } from './sessions.svelte';
  import ToolCallView from './ToolCallView.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';
  import { STATUS_TEXT } from './workflowView';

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

  /** How wide the summary of each placeholder row is, while the calls are on their way. */
  const PLACEHOLDERS = [72, 54, 80, 46, 66, 58, 76, 40, 62, 70, 50, 68];

  // The picked call stays in sight, also when the user steps to it from the detail.
  $effect(() => {
    void sessions.toolCallId;
    list?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

<section class="view" aria-label={t('views.commands')}>
  {#if calls.length === 0 && sessions.loadingConversation}
    <!-- The list it will be, with bars where the calls will stand (B6). -->
    <div class="view-columns waiting" role="status" aria-label={t('views.commands_loading')}>
      <ol class="view-list" style:width="{listWidth.width}px" aria-hidden="true">
        {#each PLACEHOLDERS as width, index (index)}
          <li class="view-row">
            <span class="number"><i class="skeleton-bar" style:width="12px"></i></span>
            <i class="skeleton-bar pill"></i>
            <i class="skeleton-bar" style:width="{width}%"></i>
          </li>
        {/each}
      </ol>
    </div>
  {:else if calls.length === 0}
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
              <Badge>{call.name}</Badge>
              <span class="grow summary">{call.summary}</span>
              {#if call.workflow}
                <!-- A workflow says how it stands, not how its call came back (WB1). -->
                <span class="workflow {call.workflow.status}">
                  {t(STATUS_TEXT[call.workflow.status])}
                </span>
              {:else if call.outcome === 'running'}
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
  /* The placeholders are there at once and only fade in. */
  .waiting {
    opacity: 0;
    animation: appear var(--motion-fast) var(--ease) forwards;
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  .waiting .view-row {
    cursor: default;
  }

  .waiting .skeleton-bar {
    height: 9px;
  }

  .waiting .pill {
    flex: none;
    width: 44px;
    height: 15px;
    border-radius: var(--radius-full);
  }

  .waiting .number {
    display: flex;
    justify-content: flex-end;
  }

  .number {
    flex: none;
    width: 22px;
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    text-align: right;
  }

  .failed .summary {
    color: var(--color-text-muted);
  }

  .running {
    flex: none;
    font-size: var(--font-size-xs);
    color: var(--color-signal-working);
  }

  .workflow {
    flex: none;
    font-size: var(--font-size-xs);
    color: var(--color-signal-done);
  }

  .workflow.running {
    color: var(--color-signal-working);
  }

  .workflow.failed {
    color: var(--color-feedback-error);
  }

  .workflow.stopped {
    color: var(--color-signal-ended);
  }
</style>
