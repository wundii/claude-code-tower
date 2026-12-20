<script lang="ts">
  // The sources of a session as one of its views (spec 0029): on the left what it searched,
  // fetched, downloaded and made of that, on the right the picked entry with where it came from
  // and what became of it. Nothing can be deleted from here.
  import { byteSize } from './byteSize';
  import type { FilePlace, Locale, OriginLink, PageAnswer, Subagent, TextKey } from './bridge';
  import CodeBlock from './CodeBlock.svelte';
  import type { Translate } from './i18n';
  import { openLink } from './links';
  import {
    isGone,
    SOURCE_FILTERS,
    SOURCE_GROUPS,
    type SessionSourcesState,
    type SourceEntry,
    type SourceFilter,
    type SourceGroup,
  } from './sessionSources.svelte';
  import Splitter from './Splitter.svelte';
  import { VIEW_LIST_MAX, VIEW_LIST_MIN, ViewListWidthState } from './viewListWidth.svelte';

  let {
    sources,
    locale,
    t,
    onShowCommand,
    onOpenFile,
    listWidth = new ViewListWidthState(),
  }: {
    sources: SessionSourcesState;
    locale: Locale;
    t: Translate;
    /** Shows a tool call of the session in the view of the commands. */
    onShowCommand: (toolId: string) => void;
    /** Shows a file in Tower. */
    onOpenFile: (path: string) => void;
    /** How wide the list is; shared by the views of a session. */
    listWidth?: ViewListWidthState;
  } = $props();

  /** How many lines of a text file stand in its detail. */
  const PREVIEW_LINES = 40;

  const FILTER_TEXTS: Record<SourceFilter, TextKey> = {
    all: 'sources.filter.all',
    web: 'sources.filter.web',
    files: 'sources.filter.files',
    temporary: 'sources.filter.temporary',
  };

  const GROUP_TEXTS: Record<SourceGroup, TextKey> = {
    searches: 'sources.group.searches',
    pages: 'sources.group.pages',
    downloads: 'sources.group.downloads',
    derived: 'sources.group.derived',
  };

  const GROUP_SIGNS: Record<SourceGroup, string> = {
    searches: 'M6 1.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4ZM9.2 9.2l3.3 3.3',
    pages:
      'M7 1.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM1.5 7h11M7 1.5c3.4 3.4 3.4 7.6 0 11M7 1.5c-3.4 3.4-3.4 7.6 0 11',
    downloads: 'M7 1.5v7M4 6l3 3 3-3M2 12h10',
    derived: 'M3 1.5v5a2 2 0 0 0 2 2h6M8.5 6 11 8.5 8.5 11',
  };

  const STATE_TEXTS: Record<FilePlace, TextKey> = {
    temporary: 'sources.state.temporary',
    project: 'sources.state.project',
    elsewhere: 'sources.state.elsewhere',
  };

  let columns = $state<HTMLDivElement>();

  const selected = $derived(sources.selected);
  const groups = $derived(
    SOURCE_GROUPS.map((group) => ({
      group,
      entries: sources.listed.filter((entry) => entry.group === group),
    })).filter(({ entries }) => entries.length > 0),
  );

  const timeFormat = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' }),
  );
  const numberFormat = $derived(new Intl.NumberFormat(locale));

  function timeText(seconds: number | null | undefined): string {
    return seconds == null ? '–' : timeFormat.format(seconds * 1000);
  }

  function fileName(path: string): string {
    return path.split('/').pop() ?? path;
  }

  function domain(url: string): string {
    return URL.canParse(url) ? new URL(url).hostname : url;
  }

  function nameOf(entry: SourceEntry): string {
    if (entry.group === 'searches') return entry.search.query;
    if (entry.group === 'pages') return entry.page.title ?? domain(entry.page.url);

    const names = entry.file.files.map((state) => fileName(state.path));

    return names.length > 1 ? `${names[0]} … ${names.at(-1)}` : (names[0] ?? '');
  }

  /** The short word at the end of the line. */
  function aboutOf(entry: SourceEntry): string {
    if (entry.group === 'searches') {
      return t('sources.hits', { count: `${entry.search.hits.length}` });
    }
    if (entry.group === 'pages') {
      const times = entry.page.fetches.length;

      return domain(entry.page.url) + (times > 1 ? ` ${times}×` : '');
    }

    const count = entry.file.files.length;

    return entry.file.program + (count > 1 ? ` ${count}×` : '');
  }

  /** The subagent that did it first, if it was not the session. */
  function agentOf(entry: SourceEntry): Subagent | null {
    if (entry.group === 'searches') return entry.search.agent ?? null;
    if (entry.group === 'pages') return entry.page.fetches[0]?.agent ?? null;

    return entry.file.agent ?? null;
  }

  function failed(entry: SourceEntry): boolean {
    if (entry.group === 'searches') return entry.search.failed != null;

    return entry.group === 'pages' && entry.page.failed;
  }

  function whoText(agent: Subagent | null | undefined): string {
    return agent == null
      ? t('sources.by_session')
      : t('sources.by_subagent', { description: agent.description });
  }

  function answerText(answer: PageAnswer): string {
    const length =
      answer.characters == null
        ? ''
        : t('sources.characters', { count: numberFormat.format(answer.characters) });

    return [answer.status, answer.content, length].filter(Boolean).join(', ');
  }

  /** The call to show for an entry: the session's own, or the one that started the subagent. */
  function callOf(entry: SourceEntry): string | null {
    const agent = agentOf(entry);
    if (agent !== null) return agent.toolId;
    if (entry.group === 'searches') return entry.search.toolId;
    if (entry.group === 'pages') return entry.page.fetches[0]?.toolId ?? null;

    return entry.file.toolId;
  }

  /** The entry one step of an origin stands for, if it is among the sources. */
  function entryOf(link: OriginLink): SourceEntry | null {
    return link.kind === 'page' ? sources.pageEntry(link.target) : sources.fileEntry(link.target);
  }

  /** The single file the detail shows the start of. */
  const previewed = $derived(
    selected !== null && 'file' in selected && selected.file.files.length === 1
      ? selected.file.files[0]
      : null,
  );
  const previewPath = $derived(previewed?.bytes == null ? null : previewed.path);
  const previewBytes = $derived(previewed?.bytes ?? null);
  let preview = $state.raw<{ code: string; language: string } | null>(null);

  // Read when another file is picked or the file has another size, not on each new list.
  $effect(() => {
    void previewBytes;
    const path = previewPath;
    preview = null;
    if (path === null) return;

    let current = true;
    void sources.loadText(path).then((file) => {
      if (!current || file === null) return;

      const code = file.text.split('\n').slice(0, PREVIEW_LINES).join('\n');
      preview = { code, language: file.language };
    });

    return () => (current = false);
  });

  /** The fetch whose answer is unfolded, by its call. */
  let unfolded = $state<string | null>(null);
  let received = $state<string | null>(null);

  async function unfold(toolId: string) {
    received = null;
    unfolded = unfolded === toolId ? null : toolId;
    if (unfolded === null) return;

    const text = await sources.loadReceived(toolId);
    // The user may have unfolded another one in the meantime.
    if (unfolded === toolId) received = text ?? '';
  }
</script>

{#snippet marks(entry: SourceEntry)}
  {@const agent = agentOf(entry)}
  {#if agent}
    <span class="view-pill agent" title={agent.description}>{t('sources.mark.subagent')}</span>
  {/if}
  {#if failed(entry)}
    <span class="view-failed">{t('sources.mark.failed')}</span>
  {/if}
  {#if 'file' in entry}
    {#if isGone(entry.file)}
      <span class="view-pill gone">{t('sources.mark.gone')}</span>
    {:else if entry.file.place === 'temporary'}
      <span class="view-pill temporary">{t('sources.mark.temporary')}</span>
    {:else if entry.file.place === 'project'}
      <span class="view-pill project">{t('sources.mark.project')}</span>
    {/if}
  {/if}
{/snippet}

{#snippet fileButtons(path: string)}
  <button type="button" class="view-button" onclick={() => onOpenFile(path)}>
    {t('files.view')}
  </button>
  <button type="button" class="view-button" onclick={() => void sources.openFolder(path)}>
    {t('sources.folder')}
  </button>
  <button type="button" class="view-button" onclick={() => void sources.save(path)}>
    {t('sources.save')}
  </button>
{/snippet}

<section class="view" aria-label={t('sources.open')}>
  {#if sources.loaded && sources.entries.length === 0}
    <p class="view-note">{t('sources.empty')}</p>
  {:else}
    <div class="view-tools" role="group" aria-label={t('sources.filter.label')}>
      <input
        type="search"
        bind:value={sources.query}
        placeholder={t('sources.search')}
        aria-label={t('sources.search')}
      />
      {#each SOURCE_FILTERS as filter (filter)}
        <button
          type="button"
          class="view-chip"
          aria-pressed={sources.filter === filter}
          onclick={() => (sources.filter = filter)}
        >
          {t(FILTER_TEXTS[filter])}<span class="count">{sources.countOf(filter)}</span>
        </button>
      {/each}
      <span class="keeps">{t('sources.keeps')}</span>
    </div>

    <div class="view-columns" bind:this={columns}>
      <div class="view-list" style:width="{listWidth.width}px">
        {#each groups as { group, entries } (group)}
          <h3>{t(GROUP_TEXTS[group])} <span class="count">{entries.length}</span></h3>
          <ul>
            {#each entries as entry (entry.id)}
              <li>
                <button
                  type="button"
                  class="view-row"
                  class:missing={'file' in entry && isGone(entry.file)}
                  title={nameOf(entry)}
                  aria-current={entry.id === selected?.id}
                  onclick={() => sources.pick(entry)}
                >
                  <svg
                    class="sign"
                    aria-hidden="true"
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                  >
                    <path
                      d={GROUP_SIGNS[group]}
                      stroke="currentColor"
                      stroke-width="1.3"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                  <span class="name grow">{nameOf(entry)}</span>
                  {@render marks(entry)}
                  <span class="about">{aboutOf(entry)}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/each}
        {#if sources.loaded && groups.length === 0}
          <p class="view-note">{t('sources.filter.none')}</p>
        {/if}
      </div>

      <Splitter
        width={listWidth.width}
        min={VIEW_LIST_MIN}
        max={VIEW_LIST_MAX}
        label={t('views.resize')}
        origin={() => columns?.getBoundingClientRect().left ?? 0}
        onResize={(width) => listWidth.resize(width)}
      />

      <div class="view-detail">
        {#if selected}
          {@const toolId = callOf(selected)}
          <div class="view-bar">
            <span class="what" title={nameOf(selected)}><strong>{nameOf(selected)}</strong></span>
            <span class="spacer"></span>
            {#if toolId}
              <button type="button" class="view-button jump" onclick={() => onShowCommand(toolId)}>
                {t('views.show_command')}
              </button>
            {/if}
          </div>

          <div class="view-scroll">
            <div class="detail">
              <div class="actions">
                {#if selected.group === 'pages'}
                  {@const url = selected.page.url}
                  <button type="button" class="view-button" onclick={() => openLink(url)}>
                    {t('sources.browser')}
                  </button>
                {:else if previewPath !== null}
                  {@render fileButtons(previewPath)}
                {/if}
                {@render marks(selected)}
              </div>
              {#if selected.group === 'searches'}
                {@const search = selected.search}
                <dl>
                  <dt>{t('sources.detail.time')}</dt>
                  <dd>{timeText(search.atSeconds)}</dd>
                  <dt>{t('sources.detail.by')}</dt>
                  <dd>{whoText(search.agent)}</dd>
                </dl>
                {#if search.failed != null}
                  <p class="error">{search.failed}</p>
                {:else if search.hits.length === 0}
                  <p class="quiet">{t('sources.no_hits')}</p>
                {/if}
                <ol class="hits">
                  {#each search.hits as hit, index (index)}
                    {@const page = hit.fetched ? sources.pageEntry(hit.url) : null}
                    <li>
                      <button
                        type="button"
                        class="link"
                        title={hit.url}
                        onclick={() => openLink(hit.url)}
                      >
                        {hit.title}
                      </button>
                      <span class="about">{domain(hit.url)}</span>
                      {#if page}
                        <button type="button" class="chip" onclick={() => sources.pick(page)}>
                          {t('sources.mark.fetched')}
                        </button>
                      {/if}
                    </li>
                  {/each}
                </ol>
              {:else if selected.group === 'pages'}
                {@const page = selected.page}
                <dl>
                  <dt>{t('sources.detail.address')}</dt>
                  <dd class="path">{page.url}</dd>
                  {#if page.saved}
                    {@const saved = page.saved}
                    <dt>{t('sources.detail.put_aside')}</dt>
                    <dd class="path">
                      {saved}
                      <button type="button" class="chip" onclick={() => onOpenFile(saved)}>
                        {t('files.view')}
                      </button>
                    </dd>
                  {/if}
                </dl>
                {#each page.fetches as fetch (fetch.toolId)}
                  <section class="fetch">
                    <dl>
                      <dt>{t('sources.detail.time')}</dt>
                      <dd>{timeText(fetch.atSeconds)}</dd>
                      <dt>{t('sources.detail.by')}</dt>
                      <dd>{whoText(fetch.agent)}</dd>
                      <dt>{t('sources.detail.answer')}</dt>
                      {#if fetch.failed != null}
                        <dd class="error">{fetch.failed}</dd>
                      {:else}
                        <dd>{fetch.answer ? answerText(fetch.answer) : '–'}</dd>
                      {/if}
                    </dl>
                    <button
                      type="button"
                      class="unfold"
                      aria-expanded={unfolded === fetch.toolId}
                      onclick={() => void unfold(fetch.toolId)}
                    >
                      <svg
                        class="chevron"
                        aria-hidden="true"
                        width="8"
                        height="8"
                        viewBox="0 0 8 8"
                        fill="none"
                      >
                        <path d="M2 1l3.5 3L2 7" stroke="currentColor" stroke-width="1.4" />
                      </svg>
                      {t('sources.received')}
                    </button>
                    {#if unfolded === fetch.toolId && received !== null}
                      <CodeBlock code={received} language="" wrapped foldAt={PREVIEW_LINES} {t} />
                    {/if}
                  </section>
                {/each}
              {:else}
                {@const file = selected.file}
                {@const bytes = file.files.reduce((sum, state) => sum + (state.bytes ?? 0), 0)}
                <dl>
                  {#if previewed}
                    <dt>{t('sources.detail.path')}</dt>
                    <dd class="path">{previewed.path}</dd>
                  {/if}
                  <dt>{t('sources.detail.size')}</dt>
                  <dd>{isGone(file) ? '–' : byteSize(bytes, locale)}</dd>
                  <dt>{t('sources.detail.time')}</dt>
                  <dd>{timeText(file.atSeconds)}</dd>
                  <dt>{t('sources.detail.made_with')}</dt>
                  <dd>{file.program}</dd>
                  <dt>{t('sources.detail.by')}</dt>
                  <dd>{whoText(file.agent)}</dd>
                  <dt>{t('sources.detail.state')}</dt>
                  <dd class:warn={!isGone(file) && file.place === 'temporary'}>
                    {t(isGone(file) ? 'sources.state.gone' : STATE_TEXTS[file.place])}
                  </dd>
                </dl>

                <h4>{t('sources.origin')}</h4>
                <ol class="chain">
                  {#each file.origin as link, index (index)}
                    {@const entry = entryOf(link)}
                    <li>
                      {#if entry}
                        <button
                          type="button"
                          class="link"
                          title={link.target}
                          onclick={() => sources.pick(entry)}
                        >
                          {link.kind === 'page' ? link.target : fileName(link.target)}
                        </button>
                      {:else if link.kind === 'page'}
                        <button type="button" class="link" onclick={() => openLink(link.target)}>
                          {link.target}
                        </button>
                      {:else}
                        <span class="path">{link.target}</span>
                      {/if}
                      {#if link.program}<span class="about">{link.program}</span>{/if}
                    </li>
                  {/each}
                  <li>
                    <strong>{nameOf(selected)}</strong>
                    <span class="about">{file.program}</span>
                  </li>
                </ol>

                {#if file.madeFromIt.length > 0}
                  <h4>{t('sources.made_from_it')}</h4>
                  <ul class="chain">
                    {#each file.madeFromIt as path (path)}
                      {@const entry = sources.fileEntry(path)}
                      {#if entry && 'file' in entry}
                        <li>
                          <button
                            type="button"
                            class="link"
                            title={path}
                            onclick={() => sources.pick(entry)}
                          >
                            {nameOf(entry)}
                          </button>
                          <span class="about">{aboutOf(entry)}</span>
                        </li>
                      {/if}
                    {/each}
                  </ul>
                {/if}

                {#if file.files.length > 1}
                  <h4>
                    {t('sources.detail.files')} <span class="count">{file.files.length}</span>
                  </h4>
                  <ul class="files">
                    {#each file.files as state (state.path)}
                      <li>
                        <span class="path" class:missing={state.bytes == null}>{state.path}</span>
                        {#if state.bytes == null}
                          <span class="view-pill gone">{t('sources.mark.gone')}</span>
                        {:else}
                          <span class="about">{byteSize(state.bytes, locale)}</span>
                          {@render fileButtons(state.path)}
                        {/if}
                      </li>
                    {/each}
                  </ul>
                {/if}

                {#if preview}
                  <h4>{t('sources.preview')}</h4>
                  <CodeBlock code={preview.code} language={preview.language} {t} />
                {/if}
              {/if}
            </div>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  input {
    flex: 1 1 180px;
    max-width: 260px;
    padding: var(--space-4) var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  input:focus {
    border-color: var(--color-brand-secondary);
    outline: none;
  }

  .keeps {
    margin-left: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  h3 {
    margin: var(--space-4) var(--space-8) var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  h3 .count,
  h4 .count {
    margin-left: var(--space-2);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  ul,
  ol {
    margin: 0 0 var(--space-10);
    padding: 0;
    list-style: none;
  }

  .sign {
    flex: none;
    color: var(--color-text-faint);
  }

  /* A long name gives way last: what stands behind it gets shorter before. */
  .view-row .name {
    flex: 1 1 auto;
    min-width: 9em;
  }

  .view-row .about {
    flex: 0 4 auto;
    min-width: 3em;
    text-align: right;
  }

  .about {
    flex: none;
    max-width: 45%;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .agent {
    --tone: var(--color-brand-secondary-end);
  }

  .temporary {
    --tone: var(--color-signal-your-turn);
  }

  .project {
    --tone: var(--color-feedback-success);
  }

  .gone {
    --tone: var(--color-text-muted);
  }

  .view-row.missing .name,
  .path.missing {
    color: var(--color-text-muted);
    text-decoration: line-through;
  }

  .detail {
    padding: var(--space-16) var(--space-16) var(--space-24);
    font-size: var(--font-size-md);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: center;
    margin-bottom: var(--space-16);
  }

  .actions:empty {
    display: none;
  }

  dl {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-6) var(--space-16);
    margin: 0 0 var(--space-16);
  }

  dt {
    color: var(--color-text-muted);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .path {
    min-width: 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    overflow-wrap: anywhere;
  }

  .error {
    color: var(--color-feedback-error);
  }

  .warn {
    color: var(--color-signal-your-turn);
  }

  .quiet {
    color: var(--color-text-muted);
  }

  h4 {
    margin: 0 0 var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .hits li,
  .chain li,
  .files li {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 28px;
  }

  .files .path {
    flex: 1;
  }

  .chain {
    margin-bottom: var(--space-16);
  }

  ol.chain li + li::before {
    content: '→';
    color: var(--color-text-faint);
  }

  .link {
    min-width: 0;
    padding: 0;
    overflow: hidden;
    font: inherit;
    color: var(--color-brand-secondary-end);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .link:hover {
    text-decoration: underline;
  }

  .chip {
    flex: none;
    padding: 0 var(--space-8);
    font: inherit;
    font-size: var(--font-size-xs);
    color: var(--color-text-normal);
    background: none;
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .chip:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .fetch {
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-surface-line);
  }

  .fetch dl {
    margin-bottom: var(--space-8);
  }

  .unfold {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    padding: var(--space-2) 0;
    font: inherit;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }

  .unfold:hover {
    color: var(--color-text-strong);
  }

  .chevron {
    transition: transform var(--motion-fast) var(--ease);
  }

  .unfold[aria-expanded='true'] .chevron {
    transform: rotate(90deg);
  }
</style>
