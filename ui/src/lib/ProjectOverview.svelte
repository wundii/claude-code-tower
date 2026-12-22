<script lang="ts">
  // A project at a glance, in the place of the console (spec 0017): first what waits for the
  // user there, sessions and merge requests alike, then the sessions at work, those at rest
  // and the earlier ones that can be taken up. Beside them stands how the repository is and
  // what changed last.
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import type {
    Locale,
    MergeRequestMark,
    Project,
    RemoteDistance,
    ResumableSession,
    Session,
  } from './bridge';
  import type { FileConflictsState } from './fileConflicts.svelte';
  import type { Translate } from './i18n';
  import ListRow from './ListRow.svelte';
  import { PIPELINE_TEXTS, reviewText } from './mergeRequestTexts';
  import { modelName } from './modelName';
  import type { ProjectOverviewState } from './projectOverview.svelte';
  import { CONTEXT_HIGH_PERCENT, contextPercent, costText } from './sessionFigures';
  import SessionMark from './SessionMark.svelte';
  import { conflictText, signalOf, signalText } from './sessionSignal';
  import { isFileChange, pathInProject, TIMELINE_KINDS } from './timelineKinds';

  let {
    project,
    sessions,
    overview,
    conflicts,
    requests = [],
    forge = false,
    distance,
    remoteBusy = false,
    locale,
    t,
    onOpenSession,
    onSendSuggestion,
    onResume,
    onNewSession,
    onTimeline,
    onStashes,
    onGitLog,
    onOpenReview,
    onMergeRequests,
    onPull,
    onPush,
    onFetch,
    onOpenFolder,
    onOpenTerminal,
  }: {
    project: Project;
    /** The sessions of the project, in the order of the side bar. */
    sessions: Session[];
    /** The latest changes and the earlier sessions of the project. */
    overview: ProjectOverviewState;
    /** Which sessions write to the same files as another one. */
    conflicts: FileConflictsState;
    /** The open merge requests of the project, as fetched last. */
    requests?: MergeRequestMark[];
    /** The project lives on GitLab or GitHub: it can have merge requests. */
    forge?: boolean;
    /** What a pull would bring in and a push take out, once it is known. */
    distance?: RemoteDistance;
    /** A fetch, pull or push of the project is under way. */
    remoteBusy?: boolean;
    locale: Locale;
    t: Translate;
    /** Shows the session in the console. */
    onOpenSession: (session: Session) => void;
    /** Sends the session what Claude Code suggests as the next message. */
    onSendSuggestion: (session: Session) => void;
    /** Takes up an earlier session of the project's folder. */
    onResume: (session: ResumableSession) => void;
    onNewSession: () => void;
    onTimeline: () => void;
    onStashes: () => void;
    /** Opens the branches and the history of the project. */
    onGitLog: () => void;
    /** Opens the review of one merge request. */
    onOpenReview: (number: number) => void;
    /** Opens the list of the merge requests. */
    onMergeRequests: () => void;
    onPull: () => void;
    /** Shows what a push would take out, before it goes. */
    onPush: () => void;
    onFetch: () => void;
    onOpenFolder: () => void;
    onOpenTerminal: () => void;
  } = $props();

  const dateTime = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );
  /** Day and time without the year, for the narrow column. */
  const shortTime = $derived(
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

  // The core says in which state a session is and in which order they stand. The page only
  // puts each one under the heading of its state; within a heading the order stays.
  /** Those that wait for the user. A muted session does not ask for attention. */
  const waiting = $derived(
    sessions.filter((session) => {
      const signal = signalOf(session);
      return !session.muted && (signal === 'needsYou' || signal === 'yourTurn');
    }),
  );
  const working = $derived(
    sessions.filter((session) => {
      const signal = signalOf(session);
      return signal === 'working' || signal === 'inTerminal' || signal === 'background';
    }),
  );
  const resting = $derived(
    sessions.filter((session) => !waiting.includes(session) && !working.includes(session)),
  );
  /** The merge requests of which the core says that they wait for the user. */
  const waitingRequests = $derived(requests.filter((request) => request.waiting));
  const waitingCount = $derived(waiting.length + waitingRequests.length);

  const toPull = $derived(distance?.toPull ?? 0);
  const toPush = $derived(distance?.toPush ?? 0);

  function lastActive(session: Session): number | null {
    const activity = overview.activity.find((entry) => entry.sessionId === session.id);
    return activity?.lastActiveSeconds ?? null;
  }

  /** When a session was last active and how many files it changed, as far as known. */
  function activityParts(session: Session): string[] {
    const activity = overview.activity.find((entry) => entry.sessionId === session.id);
    if (!activity) return [];

    const parts: string[] = [];
    if (activity.lastActiveSeconds != null) {
      const when = dateTime.format(activity.lastActiveSeconds * 1000);
      parts.push(t('projects.overview.last_active', { when }));
    }
    if (activity.changedFiles > 0) {
      parts.push(t('projects.overview.changed_files', { count: `${activity.changedFiles}` }));
    }

    return parts;
  }

  /** The second line of a session that waits: what it suggests, or what it has been doing. */
  function waitingLine(session: Session): string {
    if (session.suggestion) return t('projects.overview.suggestion', { text: session.suggestion });

    const parts = session.state === 'needsYou' ? [t('projects.overview.answer_wanted')] : [];
    if (session.details.model) parts.push(modelName(session.details.model));
    return [...parts, ...activityParts(session)].join(' · ');
  }

  /** The second line of a session at work: its model, its files, what waits and runs. */
  function workingLine(session: Session): string {
    const parts: string[] = [];
    if (session.details.model) parts.push(modelName(session.details.model));
    const activity = overview.activity.find((entry) => entry.sessionId === session.id);
    if (activity && activity.changedFiles > 0) {
      parts.push(t('projects.overview.changed_files', { count: `${activity.changedFiles}` }));
    }
    if (session.queued.length > 0) {
      parts.push(t('projects.overview.queued', { count: `${session.queued.length}` }));
    }
    if (session.background.length > 0) {
      parts.push(t('projects.overview.in_background', { count: `${session.background.length}` }));
    }

    return parts.join(' · ');
  }

  function requestLine(request: MergeRequestMark): string {
    return request.pipeline ? t(PIPELINE_TEXTS[request.pipeline.state]) : '';
  }
</script>

{#snippet marks(session: Session)}
  {@const conflict = conflictText(conflicts, session, t)}
  {#if conflict !== null}
    <SessionMark kind="conflict" label={t('sessions.conflict_mark')} title={conflict} />
  {/if}
  {#if session.muted}
    <SessionMark kind="muted" label={t('sessions.mute.mark')} />
  {/if}
{/snippet}

{#snippet figures(session: Session)}
  {@const percent = contextPercent(session.details)}
  {@const cost = costText(session.details, locale)}
  {#if percent !== null}
    <span class="context" class:high={percent >= CONTEXT_HIGH_PERCENT}>
      <span class="bar" aria-hidden="true">
        <span class="fill" style:width="{percent}%"></span>
      </span>
      {t('console.details.context', { percent: `${percent}` })}
    </span>
  {/if}
  {#if cost !== null}
    <span class="cost" title={t('console.details.cost', { amount: cost })}>{cost}</span>
  {/if}
{/snippet}

<section class="overview" aria-label={t('projects.overview.label', { name: project.name })}>
  <header>
    <h2>{project.name}</h2>
    {#if project.branch != null}
      <Button
        variant="soft"
        size="sm"
        tone="info"
        title={t('git_log.open', { name: project.name })}
        aria-label={t('git_log.open', { name: project.name })}
        onclick={onGitLog}
      >
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
          <circle cx="3" cy="2.5" r="1.5" stroke="currentColor" />
          <circle cx="3" cy="9.5" r="1.5" stroke="currentColor" />
          <circle cx="9" cy="4" r="1.5" stroke="currentColor" />
          <path d="M3 4v4M9 5.5c0 2-3 1.5-6 2.5" stroke="currentColor" />
        </svg>
        {project.branch}
      </Button>
    {/if}
    {#if project.folderMissing}
      <Badge>{t('projects.folder_missing')}</Badge>
    {/if}
    <span class="spacer"></span>
    {#if !project.folderMissing}
      <Button variant="quiet" icon label={t('projects.open_folder')} onclick={onOpenFolder}>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
          <path
            d="M1.5 3.5h4l1 1.5h6v6.5h-11z"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linejoin="round"
          />
        </svg>
      </Button>
      <Button variant="quiet" icon label={t('projects.open_terminal')} onclick={onOpenTerminal}>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
          <rect
            x="1.5"
            y="2.5"
            width="11"
            height="9"
            rx="1"
            stroke="currentColor"
            stroke-width="1.3"
          />
          <path
            d="m4 5.5 2 1.5-2 1.5M7.5 9H10"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </Button>
    {/if}
    <Button onclick={onTimeline}>{t('timeline.open')}</Button>
    {#if !project.folderMissing}
      <Button variant="primary" onclick={onNewSession}>
        {t('sessions.new.open')}
      </Button>
    {/if}
  </header>
  <p class="path">{project.path}</p>

  <div class="lage">
    <div class="main">
      {#if waitingCount > 0 || sessions.length > 0}
        <h3 class:urgent={waitingCount > 0} class:calm={waitingCount === 0}>
          {t('projects.overview.waiting')} <span class="count">{waitingCount}</span>
        </h3>
      {/if}
      {#if waitingCount > 0}
        <ul class="notes">
          {#each waiting as session (session.id)}
            {@const signal = signalOf(session)}
            {@const percent = contextPercent(session.details)}
            <li class="note {signal}">
              <span class="dot" aria-hidden="true"></span>
              <div class="text">
                <span class="first">
                  {#if session.pinned}
                    <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
                  {/if}
                  <button type="button" class="name" onclick={() => onOpenSession(session)}>
                    {session.title ?? t('sessions.untitled')}
                  </button>
                  {@render marks(session)}
                  {#if percent !== null && percent >= CONTEXT_HIGH_PERCENT}
                    <Badge tone="warning">
                      {t('console.details.context', { percent: `${percent}` })}
                    </Badge>
                  {/if}
                </span>
                <span class="second" title={waitingLine(session)}>{waitingLine(session)}</span>
              </div>
              {#if session.suggestion && signal === 'yourTurn'}
                <Button onclick={() => onSendSuggestion(session)}>
                  {t('projects.overview.send_suggestion')}
                </Button>
              {/if}
              <Button
                variant={signal === 'needsYou' ? 'urgent' : 'quiet'}
                aria-label="{t('projects.overview.open')}: {session.title ??
                  t('sessions.untitled')}"
                onclick={() => onOpenSession(session)}
              >
                {t('projects.overview.open')}
              </Button>
            </li>
          {/each}
          {#each waitingRequests as request (request.number)}
            {@const review = reviewText(request.review, t)}
            <li class="note request">
              <span class="dot {request.pipeline?.state ?? 'unknown'}" aria-hidden="true"></span>
              <div class="text">
                <span class="first">
                  <span class="reference">{request.reference}</span>
                  <button type="button" class="name" onclick={() => onOpenReview(request.number)}>
                    {request.title}
                  </button>
                  {#if review}<Badge tone="urgent">{review}</Badge>{/if}
                </span>
                <span class="second">
                  <span class="code">{request.sourceBranch}</span>
                  {#if requestLine(request) !== ''}· {requestLine(request)}{/if}
                </span>
              </div>
              <Button
                aria-label="{t('projects.overview.review')}: {request.title}"
                onclick={() => onOpenReview(request.number)}
              >
                {t('projects.overview.review')}
              </Button>
            </li>
          {/each}
        </ul>
      {:else if sessions.length > 0}
        <div class="note still">
          <span class="dot" aria-hidden="true"></span>
          <div class="text">
            <b>{t('projects.overview.nothing_waits')}</b>
            <span class="second">{t('projects.overview.nothing_waits_detail')}</span>
          </div>
        </div>
      {/if}

      {#if sessions.length === 0}
        <h3>{t('projects.overview.sessions')}</h3>
        <p class="hint">
          {project.folderMissing
            ? t('projects.overview.folder_missing')
            : t('projects.overview.no_sessions')}
        </p>
      {/if}

      {#if working.length > 0}
        <h3 class="working">
          {t('projects.overview.working')} <span class="count">{working.length}</span>
        </h3>
        <ul class="rows">
          {#each working as session (session.id)}
            {@const signal = signalOf(session)}
            <li class="session two {signal}" class:muted={session.muted}>
              <ListRow size="two" onclick={() => onOpenSession(session)}>
                <span class="dot" aria-hidden="true"></span>
                <span class="grow lines">
                  <span class="first">
                    {#if session.pinned}
                      <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
                    {/if}
                    <span class="title">{session.title ?? t('sessions.untitled')}</span>
                    {@render marks(session)}
                    {#if signal !== 'working'}
                      <span class="state">{t(signalText(signal))}</span>
                    {/if}
                  </span>
                  <span class="second">{workingLine(session)}</span>
                </span>
                {@render figures(session)}
              </ListRow>
            </li>
          {/each}
        </ul>
      {/if}

      {#if resting.length > 0}
        <h3>{t('projects.overview.resting')} <span class="count">{resting.length}</span></h3>
        <ul class="rows">
          {#each resting as session (session.id)}
            {@const signal = signalOf(session)}
            {@const active = lastActive(session)}
            <li class="session {signal}" class:muted={session.muted}>
              <ListRow size="md" onclick={() => onOpenSession(session)}>
                <span class="dot" aria-hidden="true"></span>
                {#if session.pinned}
                  <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
                {/if}
                <span class="grow title">{session.title ?? t('sessions.untitled')}</span>
                {@render marks(session)}
                {#if signal !== 'resting'}
                  <span class="state">{t(signalText(signal))}</span>
                {/if}
                {@render figures(session)}
                {#if active !== null}
                  <time
                    title={t('projects.overview.last_active', {
                      when: dateTime.format(active * 1000),
                    })}
                  >
                    {shortTime.format(active * 1000)}
                  </time>
                {/if}
              </ListRow>
            </li>
          {/each}
        </ul>
      {/if}

      {#if !project.folderMissing}
        <h3>
          {t('sessions.new.resume.title')}
          {#if overview.resumable.length > 0}
            <span class="count">{overview.resumable.length}</span>
          {/if}
        </h3>
        {#if overview.loading}
          <p class="hint">{t('projects.overview.loading')}</p>
        {:else if overview.resumable.length === 0}
          <p class="hint">{t('sessions.new.resume.empty')}</p>
        {:else}
          <ul class="rows">
            {#each overview.resumable as earlier (earlier.sessionId)}
              <li class="earlier">
                <ListRow
                  size="md"
                  disabled={earlier.runningOutside}
                  onclick={() => onResume(earlier)}
                >
                  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2.5 7a4.5 4.5 0 1 0 1.4-3.2M2.5 2.5V5H5M7 4.5V7l1.8 1.2"
                      stroke="currentColor"
                      stroke-width="1.3"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                  <span class="grow">
                    <span class="title">{earlier.title}</span>
                    {#if earlier.lastPrompt}
                      <span class="prompt">· {earlier.lastPrompt}</span>
                    {/if}
                  </span>
                  {#if earlier.runningOutside}
                    <Badge>{t('sessions.new.running_outside')}</Badge>
                  {/if}
                  <time>{shortTime.format(earlier.lastActiveSeconds * 1000)}</time>
                </ListRow>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    </div>

    {#if !project.folderMissing}
      <aside>
        {#if project.branch != null}
          <h3>{t('projects.overview.repository')}</h3>
          <dl class="repository">
            {#if toPull > 0}
              <div>
                <dt>{t('projects.overview.to_pull', { count: `${toPull}` })}</dt>
                <dd>
                  <Button size="sm" tone="info" disabled={remoteBusy} onclick={onPull}>
                    {t('git_log.remote.pull')}
                  </Button>
                </dd>
              </div>
            {/if}
            {#if toPush > 0}
              <div>
                <dt>{t('projects.overview.to_push', { count: `${toPush}` })}</dt>
                <dd>
                  <Button size="sm" tone="warning" disabled={remoteBusy} onclick={onPush}>
                    {t('git_log.remote.push')}
                  </Button>
                </dd>
              </div>
            {/if}
            {#if toPull === 0 && toPush === 0}
              <div>
                <dt>{t('projects.overview.in_sync')}</dt>
                <dd>
                  <Button variant="quiet" size="sm" disabled={remoteBusy} onclick={onFetch}>
                    {t('git_log.remote.fetch')}
                  </Button>
                </dd>
              </div>
            {/if}
            <div>
              <dt>{t('projects.overview.stashes')}</dt>
              <dd>
                {#if project.stashes > 0}
                  <Button
                    variant="quiet"
                    size="sm"
                    aria-label={t('stashes.open', { count: `${project.stashes}` })}
                    onclick={onStashes}
                  >
                    {project.stashes}
                    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M5.5 3.5 9 7l-3.5 3.5"
                        stroke="currentColor"
                        stroke-width="1.3"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </Button>
                {:else}
                  <span class="none">{t('projects.overview.none')}</span>
                {/if}
              </dd>
            </div>
            {#if forge}
              <div>
                <dt>{t('mr.title')}</dt>
                <dd>
                  {#if requests.length > 0}
                    <Button
                      variant="quiet"
                      size="sm"
                      aria-label={t('mr.open', { name: project.name })}
                      onclick={onMergeRequests}
                    >
                      {requests.length}
                      <svg
                        aria-hidden="true"
                        width="12"
                        height="12"
                        viewBox="0 0 14 14"
                        fill="none"
                      >
                        <path
                          d="M5.5 3.5 9 7l-3.5 3.5"
                          stroke="currentColor"
                          stroke-width="1.3"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>
                    </Button>
                  {:else}
                    <span class="none">{t('projects.overview.none')}</span>
                  {/if}
                </dd>
              </div>
            {/if}
          </dl>
        {/if}

        <h3>{t('projects.overview.changes')}</h3>
        {#if overview.loading}
          <p class="hint">{t('projects.overview.loading')}</p>
        {:else if overview.changes.length === 0}
          <p class="hint">{t('projects.overview.no_changes')}</p>
        {:else}
          <ul class="changes">
            {#each overview.changes as entry, index (index)}
              {@const kind = TIMELINE_KINDS[entry.event.kind]}
              {@const at = entry.event.atSeconds}
              <li class="change {kind.tone}" title={entry.sessionTitle ?? t('sessions.untitled')}>
                <time>{at != null ? shortTime.format(at * 1000) : ''}</time>
                <span class="kind">{t(kind.text)}</span>
                <span class="subject" title={entry.event.subject}>
                  {isFileChange(entry.event.kind)
                    ? pathInProject(entry.event.subject, project.path)
                    : entry.event.subject}
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </aside>
    {/if}
  </div>
</section>

<style>
  .overview {
    container-type: inline-size;
    max-width: 1040px;
    padding: var(--space-24) var(--space-24) var(--space-32);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-10);
  }

  h2 {
    margin: 0 var(--space-4) 0 0;
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  .spacer {
    flex: 1;
  }

  .path {
    margin: var(--space-4) 0 var(--space-24);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  /* What waits and the sessions, beside them the repository and the latest changes. */
  .lage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 268px;
    gap: var(--space-32);
  }

  @container (width < 760px) {
    .lage {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }

    aside {
      margin-top: var(--space-24);
    }
  }

  h3 {
    margin: var(--space-24) 0 var(--space-10);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.08em;
    color: var(--color-text-faint);
    text-transform: uppercase;
  }

  .main > h3:first-child,
  aside > h3:first-child {
    margin-top: 0;
  }

  .count {
    color: var(--color-text-muted);
  }

  .urgent .count {
    color: var(--color-signal-needs-you);
  }

  .calm .count {
    color: var(--color-signal-done);
  }

  .working .count {
    color: var(--color-signal-working);
  }

  .hint {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  ul,
  dl,
  dd {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  /* The colour of a state: of a note, of a row and of the dot in it. */
  .note,
  .session {
    --state: var(--color-signal-ended);
  }

  .needsYou {
    --state: var(--color-signal-needs-you);
  }

  .yourTurn {
    --state: var(--color-signal-your-turn);
  }

  .session.working {
    --state: var(--color-signal-working);
  }

  .inTerminal,
  .background {
    --state: var(--color-signal-background);
  }

  /* A muted session does not ask for attention: no colour of its state. */
  .session.muted {
    --state: var(--color-text-muted);
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--state);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) var(--state);
  }

  .resting .dot,
  .muted .dot {
    box-shadow: none;
  }

  /* A note: what waits for the user, with what settles it. Like a line of the start page. */
  .notes {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .note {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-height: 54px;
    padding: var(--space-8) var(--space-10) var(--space-8) var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .note.needsYou {
    border-color: color-mix(in srgb, var(--color-signal-needs-you) var(--tint-line), transparent);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-signal-needs-you) var(--tint-soft), transparent);
  }

  .note.still {
    --state: var(--color-signal-done);

    border-color: color-mix(in srgb, var(--color-signal-done) var(--tint-selected), transparent);
  }

  /* The dot of a merge request tells of its pipeline. */
  .dot.success {
    --state: var(--color-signal-done);
  }

  .dot.failed {
    --state: var(--color-feedback-error);
  }

  .dot.running,
  .dot.pending {
    --state: var(--color-signal-working);
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .text b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .first {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-width: 0;
  }

  .second {
    display: block;
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name,
  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name {
    padding: 0;
    font: inherit;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-align: left;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: var(--radius-xs);
  }

  .name:hover {
    text-decoration: underline;
  }

  .reference,
  .code {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
  }

  .reference {
    flex: none;
    color: var(--color-text-faint);
  }

  .state {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--state);
  }

  /* Rows of sessions and of earlier sessions. */
  .rows {
    margin: 0 calc(var(--space-8) * -1);
  }

  .lines {
    display: flex;
    flex-direction: column;
  }

  .two .title {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .two .second {
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .earlier svg {
    flex: none;
    color: var(--color-text-faint);
  }

  .earlier :global(button:disabled) {
    color: var(--color-text-muted);
    cursor: not-allowed;
  }

  .prompt {
    color: var(--color-text-faint);
  }

  time,
  .context,
  .cost {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  .context {
    display: flex;
    gap: var(--space-6);
    align-items: center;
  }

  .bar {
    width: 48px;
    height: 4px;
    overflow: hidden;
    background: var(--color-surface-raised);
    border-radius: var(--radius-xs);
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--color-brand-secondary-end);
    border-radius: var(--radius-xs);
  }

  .context.high {
    color: var(--color-signal-your-turn);
  }

  .context.high .fill {
    background: var(--color-signal-your-turn);
  }

  /* How the repository is: a name at the left, its value or what to do at the right. */
  .repository {
    padding: var(--space-6) var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .repository div {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
    font-size: var(--font-size-sm);
  }

  .repository div + div {
    border-top: 1px solid var(--color-surface-line);
  }

  dt {
    color: var(--color-text-muted);
  }

  dd {
    display: flex;
    min-width: 0;
  }

  .none {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .change {
    --tone: var(--color-brand-secondary-end);

    display: flex;
    gap: var(--space-8);
    align-items: baseline;
    padding: var(--space-6) 0;
    font-size: var(--font-size-sm);
  }

  .change + .change {
    border-top: 1px solid var(--color-surface-line);
  }

  .change.made {
    --tone: var(--color-feedback-success);
  }

  .change.gone {
    --tone: var(--color-feedback-error);
  }

  .change.sent {
    --tone: var(--color-brand-highlight);
  }

  .change.asked {
    --tone: var(--color-brand-secondary);
  }

  .kind {
    flex: none;
    color: var(--tone);
  }

  .subject {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
