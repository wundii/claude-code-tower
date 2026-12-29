<script lang="ts">
  // What fills the context of a session (spec 0040), as Claude Code tells it with `/context`:
  // a bar by category, the categories with their tokens, and the tables of what lies in them.
  // A new opening asks anew, one with what was kept shows that; "Neu laden" asks again.
  import { tick } from 'svelte';
  import Button from './Button.svelte';
  import type { ContextError, ContextSection, ContextUsage, Locale } from './bridge';
  import { ContextKept } from './contextKept.svelte';
  import {
    byServer,
    categoryTokens,
    cellText,
    coloursOf,
    fileOf,
    kindOf,
    nextSort,
    onDemand,
    sectionOf,
    sectionsOf,
    TOOLS_SECTION,
    shareText,
    sortedRows,
    textOf,
    type TableSort,
  } from './contextView';
  import DialogFrame from './DialogFrame.svelte';
  import { modelName } from './modelName';
  import type { Translate } from './i18n';
  import { tokenText } from './workflowView';

  let {
    load,
    locale,
    t,
    onClose,
    onOpenFile = () => {},
    skillFile = () => null,
    kept = new ContextKept(),
  }: {
    /** Asks Claude Code; rejects with a `ContextError`. */
    load: () => Promise<ContextUsage>;
    locale: Locale;
    t: Translate;
    onClose: () => void;
    /** Shows a file in the viewer: a memory file, the file of a skill. */
    onOpenFile?: (path: string) => void;
    /** The file of a skill by its name, as the session's commands know it. */
    skillFile?: (name: string) => string | null;
    /** What is shown and how the user left it; one already answered is not asked again. */
    kept?: ContextKept;
  } = $props();

  // The kept state belongs to one opening of the dialog and does not change within it.
  // svelte-ignore state_referenced_locally
  const { opened, unfolded } = kept;

  function toggled(title: string, open: boolean) {
    if (open) opened.add(title);
    else opened.delete(title);
  }

  function unfold(key: string) {
    if (unfolded.has(key)) unfolded.delete(key);
    else unfolded.add(key);
  }

  /** Opens a section and brings it into sight. */
  async function reveal(title: string) {
    opened.add(title);
    await tick();
    document
      .querySelector(`details[data-section="${CSS.escape(title)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function ariaSort(sort: TableSort | null, column: number) {
    if (sort?.column !== column) return undefined;
    return sort.down ? 'descending' : 'ascending';
  }

  const COLUMN_TEXT = {
    Tool: 'context.column.tool',
    Server: 'context.column.server',
    Type: 'context.column.type',
    Path: 'context.column.path',
    Skill: 'context.column.skill',
    Source: 'context.column.source',
    Tokens: 'context.column.tokens',
  } as const;

  const columnName = (column: string) =>
    column in COLUMN_TEXT ? t(COLUMN_TEXT[column as keyof typeof COLUMN_TEXT]) : column;

  /** The category under the pointer: the bar takes the others back, so similar colours tell apart. */
  let pointed = $state<string | null>(null);

  const shown = $derived(kept.shown);
  let asked = 0;

  async function ask() {
    const mine = ++asked;
    kept.shown = { kind: 'loading' };
    try {
      const usage: ContextUsage = await load();
      if (mine === asked) kept.shown = { kind: 'shown', usage };
    } catch (error) {
      if (mine !== asked) return;
      const known = typeof error === 'object' && error !== null && 'kind' in error;
      kept.shown = {
        kind: 'failed',
        error: known ? (error as ContextError) : { kind: 'notAsked', reason: String(error) },
      };
    }
  }

  // svelte-ignore state_referenced_locally
  if (kept.shown.kind !== 'shown') void ask();

  /** Back from a file, the content stands where the user left it. */
  function keepScroll(node: HTMLElement) {
    node.scrollTop = kept.scrollTop;
    const onScroll = () => (kept.scrollTop = node.scrollTop);
    node.addEventListener('scroll', onScroll);
    return () => node.removeEventListener('scroll', onScroll);
  }

  /** The section Tower adds about the system prompt, under the name of its category. */
  const SYSTEM_PROMPT = 'System prompt';

  const name = (raw: string) => {
    const key = textOf(raw);
    return key ? t(key) : raw;
  };
  /** How wide the names of the stand-in categories are. */
  const SKELETON_ROWS = [92, 74, 104, 168, 110, 52, 90, 82, 140];

  const percent = (usage: ContextUsage) =>
    usage.limit > 0 ? Math.round((usage.tokens / usage.limit) * 100) : 0;
</script>

{#snippet line(section: ContextSection, row: string[], hidden: number)}
  {@const file = fileOf(section, row, skillFile)}
  {@const linked = Math.max(section.columns.indexOf('Path'), 0)}
  <tr class:opens={file !== null}>
    {#each row as cell, index (index)}
      {@const column = section.columns[index] ?? ''}
      {#if index !== hidden}
        <td class:number={column === 'Tokens'} title={cell}>
          {#if file !== null && index === linked}
            <!-- A memory file or a skill opens in the viewer (KI9). -->
            <button
              type="button"
              class="link"
              title={t('context.open_file', { path: file })}
              onclick={() => onOpenFile(file)}
            >
              {cellText(column, cell, locale)}
            </button>
          {:else}
            {cellText(column, cell, locale)}
          {/if}
        </td>
      {/if}
    {/each}
  </tr>
{/snippet}

<DialogFrame name="context" step="m" title={t('context.title')} {t} {onClose}>
  {#snippet actions()}
    <Button disabled={shown.kind === 'loading'} onclick={ask}>
      {t('context.reload')}
    </Button>
  {/snippet}

  <div class="context" {@attach keepScroll}>
    {#if shown.kind === 'loading'}
      <!-- Stand-ins in the shape of what comes: the line, the bar, the categories and the
           sections, with the light that runs over every placeholder in Tower. -->
      <div class="skeleton" role="status" aria-label={t('context.loading')}>
        <p class="summary">
          <span class="skeleton-bar" style:width="64px">&nbsp;</span>
          <span class="skeleton-bar" style:width="190px">&nbsp;</span>
        </p>
        <span class="skeleton-bar bar"></span>
        <ul class="categories">
          {#each SKELETON_ROWS as width, index (index)}
            <li>
              <span class="dot skeleton-bar"></span>
              <span><span class="skeleton-bar" style:width="{width}px">&nbsp;</span></span>
              <span class="number">
                <span class="skeleton-bar right" style:width="40px">&nbsp;</span>
              </span>
              <span class="number">
                <span class="skeleton-bar right" style:width="38px">&nbsp;</span>
              </span>
            </li>
          {/each}
        </ul>
        {#each [120, 128, 56] as width, index (index)}
          <div class="section">
            <span class="skeleton-bar" style:width="{width}px">&nbsp;</span>
          </div>
        {/each}
      </div>
    {:else if shown.kind === 'failed'}
      {#if shown.error?.kind === 'noConversation'}
        <p class="message">{t('context.no_conversation')}</p>
      {:else}
        <p class="message">{t('context.failed')}</p>
        {#if shown.error?.kind === 'notAsked' || shown.error?.kind === 'notUnderstood'}
          <p class="reason">{shown.error.reason}</p>
        {:else if shown.error?.kind === 'unknownSession'}
          <p class="reason">{t('context.unknown_session')}</p>
        {/if}
      {/if}
    {:else}
      {@const usage = shown.usage}
      {@const colours = coloursOf(usage.categories)}
      <p class="summary">
        {#if usage.model}<b title={usage.model}>{modelName(usage.model)}</b>{/if}
        <span>
          {t('context.tokens', {
            used: tokenText(usage.tokens, locale),
            limit: tokenText(usage.limit, locale),
            percent: `${percent(usage)}`,
          })}
        </span>
      </p>

      <div class="bar" aria-hidden="true">
        {#each usage.categories as category, index (category.name)}
          <i
            class={kindOf(category)}
            class:muted={pointed !== null && pointed !== category.name}
            style:flex-grow={category.permille}
            style:background={kindOf(category) === 'used' ? colours[index] : undefined}
            title={name(category.name)}
          ></i>
        {/each}
      </div>

      {@const sections = sectionsOf(usage)}
      {@const deferredTools = categoryTokens(
        usage.categories,
        'context.category.system_tools_deferred',
      )}
      <!-- Left with the list, not with the row: the gap between two rows does not flicker. -->
      <ul class="categories" onpointerleave={() => (pointed = null)}>
        {#each usage.categories as category, index (category.name)}
          {@const section = sectionOf(category, sections)}
          <li class={kindOf(category)} onpointerenter={() => (pointed = category.name)}>
            <span class="dot" style:background={colours[index]} aria-hidden="true"></span>
            {#if textOf(category.name) === 'context.category.system_prompt'}
              <!-- What the system prompt holds, since its words are not to be had (KI13). -->
              <button
                type="button"
                class="name link"
                title={t('context.show_section', { name: name(category.name) })}
                onclick={() => reveal(SYSTEM_PROMPT)}
              >
                {name(category.name)}
              </button>
            {:else if section}
              <!-- A category whose content is listed below opens its table (KI6). -->
              <button
                type="button"
                class="name link"
                title={t('context.show_section', { name: name(section.title) })}
                onclick={() => reveal(section.title)}
              >
                {name(category.name)}
              </button>
            {:else}
              <span class="name">{name(category.name)}</span>
            {/if}
            <span class="number">{tokenText(category.tokens, locale) || '0'}</span>
            <span class="number share">{shareText(category.permille, locale)}</span>
          </li>
        {/each}
      </ul>

      {#if usage.categories.some((category) => textOf(category.name) === 'context.category.system_prompt')}
        <details
          class="section"
          data-section={SYSTEM_PROMPT}
          open={opened.has(SYSTEM_PROMPT)}
          ontoggle={(event) => toggled(SYSTEM_PROMPT, event.currentTarget.open)}
        >
          <summary>{name(SYSTEM_PROMPT)}</summary>
          <p class="note">{t('context.system_prompt')}</p>
        </details>
      {/if}

      {#each sections as section (section.title)}
        {@const sort = kept.sorts[section.title] ?? null}
        {@const rows = sortedRows(section, sort)}
        {@const groups = byServer(section, rows)}
        <!-- Grouped by server, the column of the server says nothing new. -->
        {@const hidden = groups ? section.columns.indexOf('Server') : -1}
        <details
          class="section"
          data-section={section.title}
          open={opened.has(section.title)}
          ontoggle={(event) => toggled(section.title, event.currentTarget.open)}
        >
          <summary>
            {name(section.title)}
            <span class="count">· {section.rows.length}</span>
            {#if onDemand(section, usage.categories)}
              <span class="badge">{t('context.on_demand')}</span>
            {/if}
          </summary>
          {#if section.title === TOOLS_SECTION && deferredTools > 0}
            <!-- Which of them wait for their use, Claude Code does not say (KI12). -->
            <p class="note">
              {t('context.tools_deferred', { tokens: tokenText(deferredTools, locale) })}
            </p>
          {/if}
          <table>
            <thead>
              <tr>
                {#each section.columns as column, index (index)}
                  {#if index !== hidden}
                    <th class:number={column === 'Tokens'} aria-sort={ariaSort(sort, index)}>
                      <!-- A click sorts by the column, a second turns it, a third goes back (KI7). -->
                      <button
                        type="button"
                        onclick={() => (kept.sorts[section.title] = nextSort(sort, index, column))}
                      >
                        {columnName(column)}
                        {#if sort?.column === index}<span aria-hidden="true">
                            {sort.down ? '↓' : '↑'}
                          </span>{/if}
                      </button>
                    </th>
                  {/if}
                {/each}
              </tr>
            </thead>
            {#if groups}
              <!-- The MCP tools by server, the heaviest first, each with its sum (KI8). -->
              {#each groups as group (group.name)}
                {@const folded = !unfolded.has(`${section.title}/${group.name}`)}
                <tbody>
                  <tr class="group">
                    <td colspan={section.columns.length - (hidden >= 0 ? 1 : 0)}>
                      <button
                        type="button"
                        aria-expanded={!folded}
                        onclick={() => unfold(`${section.title}/${group.name}`)}
                      >
                        <span class="chevron" class:folded aria-hidden="true">▸</span>
                        {group.name}
                        <span class="count">· {group.rows.length}</span>
                        <span class="sum">{tokenText(group.tokens, locale) || '0'}</span>
                      </button>
                    </td>
                  </tr>
                  {#if !folded}
                    {#each group.rows as row, rowIndex (rowIndex)}
                      {@render line(section, row, hidden)}
                    {/each}
                  {/if}
                </tbody>
              {/each}
            {:else}
              <tbody>
                {#each rows as row, rowIndex (rowIndex)}
                  {@render line(section, row, hidden)}
                {/each}
              </tbody>
            {/if}
          </table>
        </details>
      {/each}
    {/if}
  </div>
</DialogFrame>

<style>
  /* The frame gives its content the room between head and footer; long tables scroll in
     it instead of running below the footer. */
  .context {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    padding: var(--space-6) var(--space-24) var(--space-16);
    font-size: var(--font-size-md);
    color: var(--color-text);
  }

  /* Nothing in it shrinks: what does not fit scrolls. */
  .context > :global(*) {
    flex: none;
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-12);
    margin: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .summary b {
    color: var(--color-text);
    font-weight: var(--font-weight-strong);
  }

  .bar {
    display: flex;
    height: 12px;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--color-surface-line);
  }

  .bar i {
    display: block;
    flex-basis: 0;
    min-width: 0;
    transition:
      opacity var(--motion-fast) var(--ease),
      filter var(--motion-fast) var(--ease);
  }

  .bar i.muted {
    opacity: var(--opacity-muted);
    filter: saturate(0.5);
  }

  .bar i + i {
    border-left: 1px solid var(--color-surface, transparent);
  }

  .bar i.free {
    background: transparent;
  }

  .bar i.buffer,
  .categories .buffer .dot {
    background: repeating-linear-gradient(
      -45deg,
      var(--color-text-faint) 0 3px,
      transparent 3px 6px
    ) !important;
  }

  .categories {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .categories li {
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) 70px 64px;
    align-items: center;
    gap: var(--space-10);
    min-height: 24px;
  }

  .categories .free .dot {
    background: transparent !important;
    border: 1px solid var(--color-text-faint);
  }

  .categories .free,
  .categories .buffer {
    color: var(--color-text-muted);
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: var(--radius-sm);
    box-sizing: border-box;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .number {
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
    color: var(--color-text-muted);
  }

  .share {
    color: var(--color-text-faint);
  }

  .section {
    border-top: 1px solid var(--color-surface-line);
    padding-top: var(--space-10);
  }

  .section summary {
    cursor: pointer;
    font-weight: var(--font-weight-strong);
    user-select: none;
  }

  .section .count {
    font-weight: var(--font-weight-normal);
    color: var(--color-text-faint);
  }

  .section .badge {
    margin-left: var(--space-6);
    padding: 1px var(--space-6);
    border-radius: var(--radius-full);
    font-size: 0.85em;
    font-weight: var(--font-weight-normal);
    color: var(--color-text-muted);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-soft), transparent);
  }

  .note {
    margin: var(--space-6) 0 var(--space-8);
    font-size: 0.92em;
    line-height: 1.45;
    color: var(--color-text-muted);
  }

  table {
    width: 100%;
    margin-top: var(--space-8);
    border-collapse: collapse;
    table-layout: fixed;
    font-size: var(--font-size-sm);
  }

  th {
    text-align: left;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
    padding: var(--space-2) var(--space-8) var(--space-4) 0;
  }

  td {
    padding: var(--space-4) var(--space-8) var(--space-4) 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-code);
    color: var(--color-text-muted);
  }

  th.number,
  td.number {
    width: 72px;
    text-align: right;
    padding-right: 0;
  }

  /* Something to open looks like text until the pointer is on it. */
  .link {
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }

  .link:hover,
  .link:focus-visible {
    color: var(--color-text);
    text-decoration: underline;
    text-decoration-color: var(--color-brand-primary);
    text-underline-offset: 3px;
  }

  .categories .link {
    color: var(--color-text);
  }

  th button {
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  th button:hover {
    color: var(--color-text-muted);
  }

  td .link {
    color: var(--color-text);
  }

  tr.group td {
    padding: var(--space-6) 0 var(--space-2);
  }

  tr.group button {
    display: flex;
    align-items: center;
    gap: var(--space-6);
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    color: var(--color-text);
    font: inherit;
    font-family: var(--font-text, inherit);
    text-align: left;
    cursor: pointer;
  }

  tr.group .sum {
    margin-left: auto;
    font-family: var(--font-code);
    color: var(--color-text-muted);
  }

  .chevron {
    display: inline-block;
    transition: transform var(--motion-fast) var(--ease);
    transform: rotate(90deg);
    color: var(--color-text-faint);
  }

  .chevron.folded {
    transform: none;
  }

  .message {
    margin: var(--space-8) 0 0;
  }

  .reason {
    margin: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .skeleton .skeleton-bar {
    display: inline-block;
    line-height: 1.1;
  }

  .skeleton .bar {
    display: block;
    height: 12px;
  }

  .skeleton .dot {
    display: block;
    width: 10px;
    height: 10px;
    border-radius: var(--radius-sm);
  }

  .skeleton .right {
    float: right;
  }
</style>
