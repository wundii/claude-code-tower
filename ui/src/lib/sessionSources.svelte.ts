// What a session took from the web and made of it, as its view shows it (spec 0029): the
// entries in their groups, what the list is narrowed to, and which entry is picked. All of it
// comes from the core.

import type { Bridge, Session, SessionSources, SourceFile, WebPage, WebSearch } from './bridge';

export const SOURCE_GROUPS = ['searches', 'pages', 'downloads', 'derived'] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];

export const SOURCE_FILTERS = ['all', 'web', 'files', 'temporary'] as const;
export type SourceFilter = (typeof SOURCE_FILTERS)[number];

/** One line of the list. `id` stays the same when the list is read again. */
export type SourceEntry =
  | { id: string; group: 'searches'; search: WebSearch }
  | { id: string; group: 'pages'; page: WebPage }
  | { id: string; group: 'downloads' | 'derived'; file: SourceFile };

/** What went well or wrong with a file the user asked something for. */
export type SourceNews = 'saved' | 'saveFailed' | 'folderFailed';

/** None of the files is there any more. */
export function isGone(file: SourceFile): boolean {
  return file.files.every((state) => state.bytes == null);
}

function entriesOf(sources: SessionSources): SourceEntry[] {
  const fileEntry = (group: 'downloads' | 'derived') => (file: SourceFile) => ({
    id: `file ${file.files[0]?.path ?? ''}`,
    group,
    file,
  });

  const entries: SourceEntry[] = [
    ...sources.searches.map((search) => ({
      id: `search ${search.toolId}`,
      group: 'searches' as const,
      search,
    })),
    ...sources.pages.map((page) => ({ id: `page ${page.url}`, group: 'pages' as const, page })),
    ...sources.downloads.map(fileEntry('downloads')),
    ...sources.derived.map(fileEntry('derived')),
  ];

  // Each line needs its own key, or the list cannot be drawn at all. Should two entries
  // still share one, the later ones are told apart by their place.
  const seen: string[] = [];
  return entries.map((entry) => {
    const twin = seen.filter((id) => id === entry.id).length;
    seen.push(entry.id);
    return twin === 0 ? entry : { ...entry, id: `${entry.id} #${twin + 1}` };
  });
}

function passes(entry: SourceEntry, filter: SourceFilter): boolean {
  const isFile = entry.group === 'downloads' || entry.group === 'derived';

  switch (filter) {
    case 'all':
      return true;
    case 'web':
      return !isFile;
    case 'files':
      return isFile;
    case 'temporary':
      return isFile && entry.file.place === 'temporary' && !isGone(entry.file);
  }
}

/** What the search looks at: names, addresses, paths, programs and the hits of a search. */
function searchedText(entry: SourceEntry): string {
  if (entry.group === 'searches') {
    return [entry.search.query, ...entry.search.hits.flatMap((hit) => [hit.title, hit.url])].join(
      '\n',
    );
  }
  if (entry.group === 'pages') return `${entry.page.title ?? ''}\n${entry.page.url}`;

  return [entry.file.program, ...entry.file.files.map((state) => state.path)].join('\n');
}

/** Whether every word of the query stands somewhere in the entry. */
function fits(entry: SourceEntry, query: string): boolean {
  const text = searchedText(entry).toLowerCase();

  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export class SessionSourcesState {
  /** The session whose sources are shown. */
  sessionId = $state<string | null>(null);
  entries = $state.raw<SourceEntry[]>([]);
  /** `false` while the list is on its way. */
  loaded = $state(false);
  filter = $state<SourceFilter>('all');
  /** What the user looks for in the list. */
  query = $state('');
  #pickedId = $state<string | null>(null);

  readonly #bridge: Bridge;
  readonly #tell: (news: SourceNews) => void;
  /** The state the session had when its sources were last read. */
  #seenState: Session['state'] | null = null;

  constructor(bridge: Bridge, tell: (news: SourceNews) => void = () => {}) {
    this.#bridge = bridge;
    this.#tell = tell;
  }

  /** The entries the filter and the search let through. */
  get listed(): SourceEntry[] {
    return this.entries.filter((entry) => passes(entry, this.filter) && fits(entry, this.query));
  }

  /** The entry the user picked, or the first one if it is not listed. */
  get selected(): SourceEntry | null {
    const listed = this.listed;

    return listed.find((entry) => entry.id === this.#pickedId) ?? listed[0] ?? null;
  }

  countOf(filter: SourceFilter): number {
    return this.entries.filter((entry) => passes(entry, filter)).length;
  }

  /** The entry of a page that was fetched. */
  pageEntry(url: string): SourceEntry | null {
    return this.entries.find((entry) => entry.group === 'pages' && entry.page.url === url) ?? null;
  }

  /** The entry a file belongs to, alone or in a group. */
  fileEntry(path: string): SourceEntry | null {
    return (
      this.entries.find(
        (entry) => 'file' in entry && entry.file.files.some((state) => state.path === path),
      ) ?? null
    );
  }

  async open(session: Session): Promise<void> {
    this.sessionId = session.id;
    this.entries = [];
    this.loaded = false;
    this.filter = 'all';
    this.query = '';
    this.#pickedId = null;
    this.#seenState = session.state;

    await this.refresh();
  }

  /** Reads the list again: files come and go without the session, too. */
  async refresh(): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null) return;

    const sources = await this.#bridge.loadSessionSources(sessionId);
    if (this.sessionId !== sessionId) return;

    this.entries = sources === null ? [] : entriesOf(sources);
    this.loaded = true;
  }

  /** The session changed. If it is the one shown and it began or ended work, its sources are
   *  read again. */
  async sessionChanged(session: Session): Promise<void> {
    if (session.id !== this.sessionId || session.state === this.#seenState) return;

    this.#seenState = session.state;
    await this.refresh();
  }

  /** Picks an entry. One that is hidden, e.g. where a file came from, takes away what hides it. */
  pick(entry: SourceEntry): void {
    if (!passes(entry, this.filter)) this.filter = 'all';
    if (!fits(entry, this.query)) this.query = '';
    this.#pickedId = entry.id;
  }

  /** What Claude got from a fetch, or `null` if that is not known. */
  async loadReceived(toolId: string): Promise<string | null> {
    if (this.sessionId === null) return null;

    return this.#bridge.loadReceivedFromWeb(this.sessionId, toolId);
  }

  /** The text of a file with its language, or `null` if it is none. */
  async loadText(path: string): Promise<{ text: string; language: string } | null> {
    const view = await this.#bridge.loadFile(path, null);

    return view.kind === 'text' ? { text: view.text, language: view.language } : null;
  }

  async openFolder(path: string): Promise<void> {
    if (this.sessionId === null) return;

    if (!(await this.#bridge.openSourceFolder(this.sessionId, path))) this.#tell('folderFailed');
  }

  /** Asks where to save a copy and writes it there. Nothing is said if the user cancels. */
  async save(path: string): Promise<void> {
    if (this.sessionId === null) return;

    const saved = await this.#bridge.saveSourceCopy(this.sessionId, path);
    if (saved === null) this.#tell('saveFailed');
    else if (saved) this.#tell('saved');
  }
}
