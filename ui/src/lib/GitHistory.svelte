<script lang="ts">
  // The history of a project, the newest commit on top, with the graph beside it (spec 0021,
  // L1 to L8). Only the rows in sight are drawn, so it stays quick however long it is.
  import { untrack } from 'svelte';
  import type { GitLogCommit, Locale, MergeRequestMark } from './bridge';
  import Button from './Button.svelte';
  import { graphWidth, ROW_HEIGHT } from './gitGraph';
  import GitGraphCell from './GitGraphCell.svelte';
  import { isFiltered, type GitLogState } from './gitLog.svelte';
  import { marksOf, requestsByCommit } from './gitMarks';
  import { commitTime } from './gitTime';
  import type { Translate } from './i18n';

  let {
    log,
    requests = [],
    locale,
    t,
  }: {
    log: GitLogState;
    /** The open merge requests, marked at their branch and head (spec 0027, O3). */
    requests?: MergeRequestMark[];
    locale: Locale;
    t: Translate;
  } = $props();

  /** How many rows are drawn above and below those in sight. */
  const SPARE = 10;
  /** So close to the end the next commits are loaded. */
  const NEAR_END = 60;

  let list = $state<HTMLDivElement>();
  let scrollTop = $state(0);
  let height = $state(0);

  const commits = $derived(log.commits);
  const first = $derived(Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - SPARE));
  // Before it is laid out nothing is known about its height.
  const last = $derived(
    Math.min(commits.length, Math.ceil((scrollTop + (height || 600)) / ROW_HEIGHT) + SPARE),
  );
  const shown = $derived(commits.slice(first, last));

  const marks = $derived(marksOf(log.refs?.refs ?? []));
  const requestMarks = $derived(requestsByCommit(requests, log.refs?.refs ?? []));
  const unpushed = $derived(new Set(log.refs?.unpushed ?? []));
  const remoteOnly = $derived(new Set(log.refs?.remoteOnly ?? []));
  const selected = $derived(new Set(log.selected));
  const width = $derived(graphWidth(commits.map((commit) => commit.graph ?? null)));

  $effect(() => {
    if (last > commits.length - NEAR_END && log.more && !log.loading) {
      untrack(() => void log.loadMore());
    }
  });

  function indexOf(id: string | null): number {
    return commits.findIndex((commit) => commit.id === id);
  }

  /** Scrolls as little as needed to show the row, or so that it stands in the middle. */
  function bringIntoSight(index: number, middle = false) {
    if (!list || index < 0) return;

    const top = index * ROW_HEIGHT;
    const room = list.clientHeight;
    if (top >= list.scrollTop && top + ROW_HEIGHT <= list.scrollTop + room) return;

    if (middle) list.scrollTop = Math.max(0, top - room / 2);
    else if (top < list.scrollTop) list.scrollTop = top;
    else list.scrollTop = top + ROW_HEIGHT - room;
  }

  $effect(() => {
    const wanted = log.wanted;
    if (wanted && list) untrack(() => bringIntoSight(indexOf(wanted.id), true));
  });

  // If commits come in on top, what is in sight stays where it is (H3).
  let before: { commits: GitLogCommit[]; project: unknown; filters: unknown } | null = null;
  $effect.pre(() => {
    const now = { commits, project: log.project, filters: log.filters };
    untrack(() => {
      const old = before;
      before = now;
      if (!list || !old || old.commits === now.commits || list.scrollTop === 0) return;
      if (old.project !== now.project) return;
      if (old.filters !== now.filters) {
        list.scrollTop = 0;
        return;
      }

      const row = Math.floor(list.scrollTop / ROW_HEIGHT);
      const index = indexOf(old.commits[row]?.id ?? null);
      if (index < 0 || index === row) return;
      const target = list.scrollTop + (index - row) * ROW_HEIGHT;
      // Only once the list is as long as it has to be.
      requestAnimationFrame(() => {
        if (list) list.scrollTop = target;
      });
    });
  });

  function onKeydown(event: KeyboardEvent) {
    const at = indexOf(log.active);
    const page = Math.max(1, Math.floor((height || 600) / ROW_HEIGHT) - 1);
    const targets: Record<string, number | undefined> = {
      ArrowUp: at - 1,
      ArrowDown: at + 1,
      PageUp: at - page,
      PageDown: at + page,
      Home: 0,
      End: commits.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined || commits.length === 0) return;

    event.preventDefault();
    const index = Math.max(0, Math.min(commits.length - 1, target));
    log.pick(commits[index]!.id, event.shiftKey ? 'extend' : 'alone');
    bringIntoSight(index);
  }

  function onPick(event: MouseEvent, id: string) {
    if (event.shiftKey) log.pick(id, 'extend');
    else log.pick(id, event.ctrlKey || event.metaKey ? 'add' : 'alone');
  }
</script>

<!-- Git answers mostly at once; only what takes longer is worth a word. -->
{#if log.loading || log.loadingMore}
  <div class="view-progress late"></div>
{/if}
<div
  class="history"
  class:loading={log.loading}
  role="listbox"
  tabindex="0"
  aria-label={t('git_log.history')}
  aria-multiselectable="true"
  aria-busy={log.loading}
  aria-activedescendant={log.active === null ? undefined : `commit-${log.active}`}
  bind:this={list}
  bind:clientHeight={height}
  onscroll={() => (scrollTop = list?.scrollTop ?? 0)}
  onkeydown={onKeydown}
>
  {#if commits.length === 0 && !log.loading}
    {#if isFiltered(log.filters)}
      <div class="none">
        <p>{t('git_log.none')}</p>
        <Button onclick={() => void log.resetFilters()}>
          {t('git_log.filter.reset')}
        </Button>
      </div>
    {:else}
      <p class="view-note">{t('git_log.empty')}</p>
    {/if}
  {/if}
  <div class="all" role="presentation" style:height="{commits.length * ROW_HEIGHT}px">
    {#each shown as commit, index (commit.id)}
      <!-- The keyboard is the list's: it moves over the rows with the arrow keys. -->
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div
        class="commit"
        class:remote={remoteOnly.has(commit.id)}
        id="commit-{commit.id}"
        role="option"
        tabindex="-1"
        aria-selected={selected.has(commit.id)}
        style:top="{(first + index) * ROW_HEIGHT}px"
        style:height="{ROW_HEIGHT}px"
        onclick={(event) => onPick(event, commit.id)}
      >
        {#if commit.graph}
          <GitGraphCell row={commit.graph} {width} merge={commit.parents.length > 1} />
        {/if}
        {#each marks.get(commit.id) ?? [] as mark (mark.text)}
          <span class="mark {mark.kind}" title={mark.text}>{mark.text}</span>
        {/each}
        {#each requestMarks.get(commit.id) ?? [] as request (request.number)}
          <span
            class="mark request"
            class:reviewer={request.reviewer}
            title="{request.reference} {request.title}"
          >
            {request.reference}
          </span>
        {/each}
        {#if unpushed.has(commit.id)}
          <span class="mark unpushed" title={t('git_log.not_pushed')}>
            <span class="words">{t('git_log.not_pushed')}</span>
            <span class="arrow" aria-hidden="true">↑</span>
          </span>
        {/if}
        <span class="subject" title={commit.subject}>{commit.subject}</span>
        <span class="author" title="{commit.author} <{commit.email}>">{commit.author}</span>
        <time>{commitTime(commit.atSeconds, locale)}</time>
        <span class="id">{commit.id.slice(0, 7)}</span>
      </div>
    {/each}
  </div>
</div>

<style>
  .history {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    outline: none;
    container-type: inline-size;
    /* The rows move with what comes in above them; the browser must not do it, too. */
    overflow-anchor: none;
  }

  .history.loading .all {
    opacity: var(--opacity-muted);
  }

  .all {
    position: relative;
    transition: opacity var(--motion-fast) var(--ease) 150ms;
  }

  .commit {
    position: absolute;
    right: 0;
    left: 0;
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: 0 var(--space-12) 0 var(--space-10);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
  }

  .commit:hover {
    background: var(--color-surface-hover);
  }

  .commit[aria-selected='true'] {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
  }

  .history:focus-visible .commit[aria-selected='true'] {
    box-shadow: inset 2px 0 var(--color-brand-primary);
  }

  .commit.remote .subject,
  .commit.remote .author {
    opacity: var(--opacity-muted);
  }

  .subject {
    flex: 1;
    min-width: 80px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .author {
    flex: none;
    width: 110px;
    overflow: hidden;
    color: var(--color-text-muted);
    text-overflow: ellipsis;
  }

  time {
    flex: none;
    width: 112px;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    text-align: right;
  }

  .id {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .mark {
    --tone: var(--color-text-muted);

    flex: 0 1 auto;
    min-width: 40px;
    max-width: 220px;
    padding: 0 var(--space-8);
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    line-height: 17px;
    color: var(--tone);
    text-overflow: ellipsis;
    background: color-mix(in srgb, var(--tone) var(--tint-hover), transparent);
    border: 1px solid color-mix(in srgb, var(--tone) var(--tint-selected), transparent);
    border-radius: var(--radius-md);
  }

  .mark.head {
    --tone: var(--color-brand-primary);

    font-weight: var(--font-weight-bold);
  }

  .mark.local {
    --tone: var(--color-brand-secondary-end);
  }

  .mark.tag {
    --tone: var(--color-signal-your-turn);
  }

  /* An open merge request (spec 0027, O3); yellow if the user reviews it. */
  .mark.request {
    --tone: var(--color-text-normal);

    flex: none;
    min-width: 0;
    border-style: dotted;
  }

  .mark.request.reviewer {
    --tone: var(--color-signal-your-turn);

    font-weight: var(--font-weight-strong);
    border-style: solid;
  }

  .mark.unpushed {
    --tone: var(--color-signal-working);

    flex: none;
    font-family: var(--font-text);
    border-style: dashed;
  }

  .arrow {
    display: none;
  }

  /* With little room the subject comes first: the rest steps back, the least needed first. */
  @container (width < 720px) {
    .id {
      display: none;
    }

    .mark {
      max-width: 150px;
    }
  }

  @container (width < 540px) {
    .author,
    .words {
      display: none;
    }

    .arrow {
      display: inline;
    }

    .mark {
      max-width: 110px;
    }

    .mark.unpushed {
      min-width: 0;
    }
  }

  .none {
    display: grid;
    gap: var(--space-12);
    place-items: center;
    padding: var(--space-32) var(--space-16);
    color: var(--color-text-muted);
  }

  .none p {
    margin: 0;
  }
</style>
