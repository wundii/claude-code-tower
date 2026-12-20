<script lang="ts">
  // The search in the history and what it is narrowed to (spec 0021, F1 to F8). What is set
  // stands there as a chip of its own.
  import type { Locale } from './bridge';
  import FilterChoices from './FilterChoices.svelte';
  import FilterPopup from './FilterPopup.svelte';
  import { isFiltered, type DateFilter, type GitLogState } from './gitLog.svelte';
  import { refName } from './gitMarks';
  import type { Translate } from './i18n';

  let { log, locale, t }: { log: GitLogState; locale: Locale; t: Translate } = $props();

  const LAST = [
    { days: 1, text: 'git_log.date.day' },
    { days: 7, text: 'git_log.date.week' },
    { days: 30, text: 'git_log.date.month' },
  ] as const;

  let refSearch = $state('');
  let authorSearch = $state('');
  let pathSearch = $state('');
  let foundPaths = $state.raw<string[]>([]);

  const filters = $derived(log.filters);

  function holds(text: string, part: string): boolean {
    return text.toLowerCase().includes(part.trim().toLowerCase());
  }

  const refChoices = $derived(
    (log.refs?.refs ?? [])
      .map((ref) => ({ value: ref.id, label: refName(ref) }))
      .filter((choice) => holds(choice.label, refSearch)),
  );

  const authorChoices = $derived(
    log.authors
      .map((author) => ({
        value: author.email,
        label: author.me ? `${t('git_log.filter.me')} (${author.name})` : author.name,
        hint: `${author.name} <${author.email}>`,
      }))
      .filter((choice) => holds(`${choice.label} ${choice.value}`, authorSearch)),
  );

  /** Without a search the paths that are chosen stand there, to take them away again. */
  const pathChoices = $derived(
    (pathSearch.trim() === '' ? filters.paths : foundPaths).map((path) => ({
      value: path,
      label: path,
    })),
  );

  let pathsAsked = 0;

  async function searchPaths(text: string) {
    pathSearch = text;
    const asked = ++pathsAsked;
    const found = await log.findPaths(text);
    if (asked === pathsAsked) foundPaths = found;
  }

  function toggled(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((other) => other !== value) : [...list, value];
  }

  function dayText(day: string): string {
    const [year = 0, month = 1, date = 1] = day.split('-').map(Number);

    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(year, month - 1, date));
  }

  function dateText(date: DateFilter): string {
    if (date.kind === 'last') return t(LAST.find(({ days }) => days === date.days)!.text);
    if (date.to === '') return t('git_log.date.since', { from: dayText(date.from) });
    if (date.from === '') return t('git_log.date.until', { to: dayText(date.to) });

    return t('git_log.date.range', { from: dayText(date.from), to: dayText(date.to) });
  }

  const range = $derived(filters.date?.kind === 'range' ? filters.date : { from: '', to: '' });

  function setRange(changes: { from?: string; to?: string }) {
    const { from, to } = { ...range, ...changes };
    void log.narrow({ date: from === '' && to === '' ? null : { kind: 'range', from, to } });
  }

  interface Chip {
    key: string;
    text: string;
    remove: () => void;
  }

  const chips = $derived.by((): Chip[] => {
    const all: Chip[] = filters.refs.map((id) => {
      const ref = log.refs?.refs.find((candidate) => candidate.id === id);
      return { key: id, text: ref ? refName(ref) : id, remove: () => void log.toggleRef(id) };
    });
    for (const email of filters.authors) {
      const author = log.authors.find((candidate) => candidate.email === email);
      all.push({
        key: `author ${email}`,
        text: author?.name ?? email,
        remove: () => void log.narrow({ authors: toggled(filters.authors, email) }),
      });
    }
    if (filters.date !== null) {
      all.push({
        key: 'date',
        text: dateText(filters.date),
        remove: () => void log.narrow({ date: null }),
      });
    }
    for (const path of filters.paths) {
      all.push({
        key: `path ${path}`,
        text: path,
        remove: () => void log.narrow({ paths: toggled(filters.paths, path) }),
      });
    }

    return all;
  });

  // The names behind the addresses of kept filters.
  $effect(() => {
    if (filters.authors.length > 0) void log.loadAuthors();
  });
</script>

<div class="bar" role="group" aria-label={t('git_log.filter.label')}>
  <input
    type="search"
    class="search"
    aria-label={t('git_log.filter.search')}
    placeholder={t('git_log.filter.search')}
    value={filters.text}
    oninput={(event) => log.search(event.currentTarget.value)}
  />

  <FilterPopup label={t('git_log.filter.branch')} pressed={filters.refs.length > 0}>
    <FilterChoices
      label={t('git_log.filter.branch')}
      search={refSearch}
      choices={refChoices}
      chosen={filters.refs}
      nothing={t('git_log.tree.nothing')}
      onSearch={(text) => (refSearch = text)}
      onToggle={(id) => void log.toggleRef(id)}
      {t}
    />
  </FilterPopup>

  <FilterPopup
    label={t('git_log.filter.author')}
    pressed={filters.authors.length > 0}
    onOpen={() => void log.loadAuthors()}
  >
    <FilterChoices
      label={t('git_log.filter.author')}
      search={authorSearch}
      choices={authorChoices}
      chosen={filters.authors}
      nothing={t('git_log.tree.nothing')}
      onSearch={(text) => (authorSearch = text)}
      onToggle={(email) => void log.narrow({ authors: toggled(filters.authors, email) })}
      {t}
    />
  </FilterPopup>

  <FilterPopup label={t('git_log.filter.date')} pressed={filters.date !== null}>
    {#snippet children(close)}
      {#each LAST as choice (choice.days)}
        <button
          type="button"
          class="last"
          aria-pressed={filters.date?.kind === 'last' && filters.date.days === choice.days}
          onclick={() => {
            close();
            void log.narrow({ date: { kind: 'last', days: choice.days } });
          }}
        >
          {t(choice.text)}
        </button>
      {/each}
      <div class="range">
        <label>
          {t('git_log.date.from')}
          <input
            type="date"
            value={range.from}
            max={range.to || undefined}
            onchange={(event) => setRange({ from: event.currentTarget.value })}
          />
        </label>
        <label>
          {t('git_log.date.to')}
          <input
            type="date"
            value={range.to}
            min={range.from || undefined}
            onchange={(event) => setRange({ to: event.currentTarget.value })}
          />
        </label>
      </div>
    {/snippet}
  </FilterPopup>

  <FilterPopup label={t('git_log.filter.path')} pressed={filters.paths.length > 0}>
    <FilterChoices
      label={t('git_log.filter.path')}
      search={pathSearch}
      choices={pathChoices}
      chosen={filters.paths}
      nothing={pathSearch.trim() === '' ? t('git_log.filter.path_hint') : t('git_log.tree.nothing')}
      onSearch={(text) => void searchPaths(text)}
      onToggle={(path) => void log.narrow({ paths: toggled(filters.paths, path) })}
      {t}
    />
  </FilterPopup>

  {#each chips as chip (chip.key)}
    <span class="chip" title={chip.text}>
      <span class="text">{chip.text}</span>
      <button
        type="button"
        aria-label={t('git_log.filter.remove', { name: chip.text })}
        onclick={chip.remove}
      >
        ×
      </button>
    </span>
  {/each}
  {#if isFiltered(filters)}
    <button type="button" class="reset" onclick={() => void log.resetFilters()}>
      {t('git_log.filter.reset')}
    </button>
  {/if}
</div>

<style>
  .bar {
    /* Its panels open over the history below it. */
    position: relative;
    z-index: 2;
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: center;
    min-height: 44px;
    padding: var(--space-6) var(--space-12);
    border-bottom: 1px solid var(--color-surface-line);
  }

  .search {
    flex: 0 1 220px;
    min-width: 120px;
    height: 28px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .chip {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    max-width: 220px;
    padding: 1px var(--space-2) 1px var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-radius: var(--radius-full);
  }

  .chip .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip button {
    flex: none;
    width: 20px;
    height: 20px;
    padding: 0;
    font-size: var(--font-size-lg);
    line-height: 1;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .chip button:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .reset {
    padding: 0 var(--space-4);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-brand-secondary-end);
    white-space: nowrap;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .reset:hover {
    text-decoration: underline;
  }

  .last {
    min-height: 30px;
    padding: 0 var(--space-10);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    text-align: left;
    background: none;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .last:hover {
    background: var(--color-surface-hover);
  }

  .last[aria-pressed='true'] {
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
  }

  .range {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-8);
    padding: var(--space-8) var(--space-4) var(--space-2);
    border-top: 1px solid var(--color-surface-line);
  }

  .range label {
    display: grid;
    gap: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .range input {
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 var(--space-6);
    font: inherit;
    font-size: var(--font-size-sm);
    color: var(--color-text-strong);
    color-scheme: dark;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }
</style>
