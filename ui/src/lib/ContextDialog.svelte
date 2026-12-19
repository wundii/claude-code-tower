<script lang="ts">
  // What fills the context of a session (spec 0040), as Claude Code tells it with `/context`:
  // a bar by category, the categories with their tokens, and the tables of what lies in them.
  // Every opening asks anew; "Neu laden" asks again.
  import { tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import type { ContextError, ContextSection, ContextUsage, Locale } from './bridge';
  import {
    byServer,
    cellText,
    coloursOf,
    fileOf,
    kindOf,
    nextSort,
    sectionOf,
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
  } = $props();

  /** The sections the user opened, by their title; they stay open over "Neu laden". */
  const opened = new SvelteSet<string>();
  /** The groups of a table that are unfolded, as `section/group`. */
  const unfolded = new SvelteSet<string>();
  /** How each table is sorted, by the title of its section. */
  let sorts = $state<Record<string, TableSort | null>>({});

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

  type State =
    | { kind: 'loading' }
    | { kind: 'shown'; usage: ContextUsage }
    | { kind: 'failed'; error: ContextError | null };

  let shown = $state<State>({ kind: 'loading' });
  let asked = 0;

  async function ask() {
    const mine = ++asked;
    shown = { kind: 'loading' };
    try {
      const usage = await load();
      if (mine === asked) shown = { kind: 'shown', usage };
    } catch (error) {
      if (mine !== asked) return;
      const known = typeof error === 'object' && error !== null && 'kind' in error;
      shown = { kind: 'failed', error: known ? (error as ContextError) : null };
    }
  }

  void ask();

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
    <button type="button" class="reload" disabled={shown.kind === 'loading'} onclick={ask}>
      {t('context.reload')}
    </button>
  {/snippet}

  <div class="context">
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
        {#if shown.error?.kind === 'notAsked'}
          <p class="reason">{shown.error.reason}</p>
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
            style:flex-grow={category.permille}
            style:background={kindOf(category) === 'used' ? colours[index] : undefined}
            title={name(category.name)}
          ></i>
        {/each}
      </div>

      <ul class="categories">
        {#each usage.categories as category, index (category.name)}
          {@const section = sectionOf(category, usage.sections)}
          <li class={kindOf(category)}>
            <span class="dot" style:background={colours[index]} aria-hidden="true"></span>
            {#if section}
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

      {#each usage.sections as section (section.title)}
        {@const sort = sorts[section.title] ?? null}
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
          </summary>
          <table>
            <thead>
              <tr>
                {#each section.columns as column, index (index)}
                  {#if index !== hidden}
                    <th class:number={column === 'Tokens'} aria-sort={ariaSort(sort, index)}>
                      <!-- A click sorts by the column, a second turns it, a third goes back (KI7). -->
                      <button
                        type="button"
                        onclick={() => (sorts[section.title] = nextSort(sort, index, column))}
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
    gap: 14px;
    padding: 6px 22px 16px;
    font-size: 13px;
    color: var(--color-text);
  }

  /* Nothing in it shrinks: what does not fit scrolls. */
  .context > :global(*) {
    flex: none;
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 0;
    font-family: var(--font-code);
    font-size: 12.5px;
    color: var(--color-text-muted);
  }

  .summary b {
    color: var(--color-text);
    font-weight: 600;
  }

  .bar {
    display: flex;
    height: 12px;
    overflow: hidden;
    border-radius: 6px;
    background: var(--color-surface-line);
  }

  .bar i {
    display: block;
    flex-basis: 0;
    min-width: 0;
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
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .categories li {
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) 70px 64px;
    align-items: center;
    gap: 10px;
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
    border-radius: 3px;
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
    font-size: 12px;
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
    padding-top: 10px;
  }

  .section summary {
    cursor: pointer;
    font-weight: 600;
    user-select: none;
  }

  .section .count {
    font-weight: 400;
    color: var(--color-text-faint);
  }

  table {
    width: 100%;
    margin-top: 8px;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 12px;
  }

  th {
    text-align: left;
    font-weight: 500;
    color: var(--color-text-faint);
    padding: 2px 8px 4px 0;
  }

  td {
    padding: 3px 8px 3px 0;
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
    padding: 6px 0 2px;
  }

  tr.group button {
    display: flex;
    align-items: center;
    gap: 6px;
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
    transition: transform 150ms;
    transform: rotate(90deg);
    color: var(--color-text-faint);
  }

  .chevron.folded {
    transform: none;
  }

  .message {
    margin: 8px 0 0;
  }

  .reason {
    margin: 0;
    font-family: var(--font-code);
    font-size: 12px;
    color: var(--color-text-faint);
  }

  .skeleton {
    display: flex;
    flex-direction: column;
    gap: 14px;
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
    border-radius: 3px;
  }

  .skeleton .right {
    float: right;
  }

  .reload {
    padding: 6px 14px;
    border: 1px solid var(--color-surface-line);
    border-radius: 6px;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .reload:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
