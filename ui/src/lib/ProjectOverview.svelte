<script lang="ts">
  // A project at a glance, in the place of the console (spec 0017): how its repository is,
  // and a departure board like that of the start page. What needs the user stands on top,
  // sessions and merge requests alike, then the sessions at work and those at rest. Below
  // stand the earlier sessions that can be taken up and what changed last.
  import { tick } from 'svelte';
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import type {
    Locale,
    MergeRequestMark,
    Project,
    RecentSession,
    RemoteDistance,
    ResumableSession,
    Session,
  } from './bridge';
  import DeparturePage from './DeparturePage.svelte';
  import { stateOf, STATUS_LENGTH, whenLength, whenText } from './departures';
  import type { FileConflictsState } from './fileConflicts.svelte';
  import FlapCell from './FlapCell.svelte';
  import FlapWord from './FlapWord.svelte';
  import FlightBoard from './FlightBoard.svelte';
  import type { Translate } from './i18n';
  import ListRow from './ListRow.svelte';
  import { PIPELINE_TEXTS, reviewText } from './mergeRequestTexts';
  import { modelName } from './modelName';
  import type { ProjectOverviewState } from './projectOverview.svelte';
  import { CONTEXT_HIGH_PERCENT, contextPercent, costText } from './sessionFigures';
  import SessionMark from './SessionMark.svelte';
  import { conflictText, signalOf } from './sessionSignal';
  import { isFileChange, pathInProject, TIMELINE_KINDS } from './timelineKinds';

  let {
    project,
    sessions,
    overview,
    recent = [],
    now,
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
    /** Where the open sessions of all projects were left: what the user wrote last. */
    recent?: RecentSession[];
    now: Date;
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

  /** The longest name that stands on flaps. A longer one is set like the wordmark. */
  const NAME_LENGTH = 20;
  /** How many sessions at rest the board shows before the others fold away. */
  const SHOWN_RESTING = 3;

  const dateTime = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );
  /** Day and time without the year, for the lists below the board. */
  const shortTime = $derived(
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );
  const timeLength = $derived(whenLength(locale));

  // The core says in which state a session is and in which order they stand. The board only
  // puts those of a state together; within a state the order stays.
  function inState(session: Session, ...signals: string[]): boolean {
    return signals.includes(signalOf(session));
  }
  /** Those that wait for the user. A muted session does not ask for attention. */
  const asking = $derived(sessions.filter((one) => !one.muted && inState(one, 'needsYou')));
  const ready = $derived(sessions.filter((one) => !one.muted && inState(one, 'yourTurn')));
  const working = $derived(
    sessions.filter((one) => inState(one, 'working', 'inTerminal', 'background')),
  );
  const resting = $derived(
    sessions.filter((one) => ![asking, ready, working].some((group) => group.includes(one))),
  );
  /** The merge requests of which the core says that they wait for the user. */
  const waitingRequests = $derived(requests.filter((request) => request.waiting));

  /** The project whose sessions at rest are all shown. */
  let unfolded = $state<string | null>(null);
  const shownResting = $derived(
    unfolded === project.path ? resting : resting.slice(0, SHOWN_RESTING),
  );

  /** The session the user boards. */
  let boarding = $state<string | null>(null);

  async function open(session: Session) {
    if (boarding !== null) return;
    boarding = session.id;
    // Once the page leaves, nothing on it is drawn anew: the status has to turn before.
    await tick();
    onOpenSession(session);
  }

  const toPull = $derived(distance?.toPull ?? 0);
  const toPush = $derived(distance?.toPush ?? 0);

  function activityOf(session: Session) {
    return overview.activity.find((entry) => entry.sessionId === session.id);
  }

  function leftOf(session: Session) {
    return recent.find((left) => left.sessionId === session.id);
  }

  /** When the session was last active: as its cell shows it, and in full. */
  function lastActive(session: Session): { text: string; title?: string } {
    const seconds = activityOf(session)?.lastActiveSeconds ?? leftOf(session)?.lastActiveSeconds;
    if (seconds == null) return { text: '' };
    const then = new Date(seconds * 1000);
    return {
      text: whenText(then, now, locale),
      title: t('projects.overview.last_active', { when: dateTime.format(then) }),
    };
  }

  /** The second line of a session: what it suggests or asks, or what it has been doing. */
  function lineOf(session: Session): string {
    const signal = signalOf(session);
    if (session.suggestion && (signal === 'yourTurn' || signal === 'resting')) {
      return t('projects.overview.suggestion', { text: session.suggestion });
    }
    const lastPrompt = leftOf(session)?.lastPrompt;
    if (signal === 'resting' && lastPrompt) return t('start_page.you', { text: lastPrompt });

    const parts = signal === 'needsYou' ? [t('projects.overview.answer_wanted')] : [];
    if (session.details.model) parts.push(modelName(session.details.model));
    const changedFiles = activityOf(session)?.changedFiles ?? 0;
    if (changedFiles > 0) {
      parts.push(t('projects.overview.changed_files', { count: `${changedFiles}` }));
    }
    if (session.queued.length > 0) {
      parts.push(t('projects.overview.queued', { count: `${session.queued.length}` }));
    }
    if (session.background.length > 0) {
      parts.push(t('projects.overview.in_background', { count: `${session.background.length}` }));
    }
    return parts.join(' · ');
  }

  /** What new there is in a merge request, if the user has reviewed it before. */
  function requestNews(request: MergeRequestMark): string | null {
    return request.review.kind === 'toReview' ? null : reviewText(request.review, t);
  }
</script>

{#snippet name(title: string, onclick: () => void)}
  <button type="button" class="name" {title} {onclick}>{title}</button>
{/snippet}

{#snippet flight(session: Session)}
  {@const state = stateOf(session, t)}
  {@const boards = boarding === session.id}
  {@const active = lastActive(session)}
  {@const conflict = conflictText(conflicts, session, t)}
  {@const percent = contextPercent(session.details)}
  {@const cost = costText(session.details, locale)}
  {@const title = session.title ?? t('sessions.untitled')}
  <li>
    <ListRow tag="div" class="flight" size="two">
      <FlapCell class="when" text={active.text} title={active.title} length={timeLength} />
      <div class="to">
        <span class="first">
          {#if session.pinned}
            <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
          {/if}
          {@render name(title, () => void open(session))}
          {#if conflict !== null}
            <SessionMark kind="conflict" label={t('sessions.conflict_mark')} title={conflict} />
          {/if}
          {#if session.muted}
            <SessionMark kind="muted" label={t('sessions.mute.mark')} />
          {/if}
        </span>
        <span class="line" title={lineOf(session)}>{lineOf(session)}</span>
      </div>
      <span class="context" class:high={percent !== null && percent >= CONTEXT_HIGH_PERCENT}>
        {#if percent !== null}
          <span class="bar" aria-hidden="true">
            <span class="fill" style:width="{percent}%"></span>
          </span>
          <span class="percent" title={t('console.details.context', { percent: `${percent}` })}>
            {percent} %
          </span>
        {/if}
        {#if cost !== null}
          <span class="cost" title={t('console.details.cost', { amount: cost })}>{cost}</span>
        {/if}
      </span>
      <span class="gate">
        <FlapCell
          text={boards ? t('console.fresh.boarding') : state.status}
          length={STATUS_LENGTH}
          tone={boards ? 'boarding' : session.muted ? 'resting' : state.tone}
        />
        <span class="action">
          {#if session.muted}
            <!-- A muted session does not ask for anything. -->
          {:else if signalOf(session) === 'needsYou'}
            <Button
              variant="urgent"
              aria-label="{t('console.question.submit')}: {title}"
              onclick={() => void open(session)}
            >
              {t('console.question.submit')}
            </Button>
          {:else if session.suggestion && signalOf(session) === 'yourTurn'}
            <Button onclick={() => onSendSuggestion(session)}>
              {t('projects.overview.send_suggestion')}
            </Button>
          {/if}
        </span>
      </span>
    </ListRow>
  </li>
{/snippet}

<DeparturePage boarding={boarding !== null}>
  <section aria-label={t('projects.overview.label', { name: project.name })}>
    <header>
      <div class="top">
        <h2>
          {#if [...project.name].length <= NAME_LENGTH}
            <span class="spoken">{project.name}</span>
            <FlapWord word={project.name} length={[...project.name].length} brand />
          {:else}
            <span class="long" title={project.name}>{project.name}</span>
          {/if}
        </h2>
        {#if project.folderMissing}
          <Badge>{t('projects.folder_missing')}</Badge>
        {/if}
        <div class="do">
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
            <Button
              variant="quiet"
              icon
              label={t('projects.open_terminal')}
              onclick={onOpenTerminal}
            >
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
            <Button variant="primary" onclick={onNewSession}>{t('sessions.new.open')}</Button>
          {/if}
        </div>
      </div>
      <div class="place">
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
        <span class="path" title={project.path}>{project.path}</span>
      </div>
    </header>

    {#if !project.folderMissing && project.branch != null}
      <ul class="gauges">
        {#if toPull > 0}
          <li>
            <span>{t('projects.overview.to_pull', { count: `${toPull}` })}</span>
            <Button tone="info" disabled={remoteBusy} onclick={onPull}>
              {t('git_log.remote.pull')}
            </Button>
          </li>
        {/if}
        {#if toPush > 0}
          <li>
            <span>{t('projects.overview.to_push', { count: `${toPush}` })}</span>
            <Button tone="warning" disabled={remoteBusy} onclick={onPush}>
              {t('git_log.remote.push')}
            </Button>
          </li>
        {/if}
        {#if toPull === 0 && toPush === 0}
          <li>
            <span>{t('projects.overview.in_sync')}</span>
            <Button variant="quiet" disabled={remoteBusy} onclick={onFetch}>
              {t('git_log.remote.fetch')}
            </Button>
          </li>
        {/if}
        <li>
          <span>{t('projects.overview.stashes')}</span>
          {#if project.stashes > 0}
            <b>{project.stashes}</b>
            <Button
              variant="quiet"
              aria-label={t('stashes.open', { count: `${project.stashes}` })}
              onclick={onStashes}
            >
              {t('start_page.show')}
            </Button>
          {:else}
            <span class="none">{t('projects.overview.none')}</span>
          {/if}
        </li>
        {#if forge}
          <li>
            <span>{t('mr.title')}</span>
            {#if requests.length > 0}
              <b>{requests.length}</b>
              <Button
                variant="quiet"
                aria-label={t('mr.open', { name: project.name })}
                onclick={onMergeRequests}
              >
                {t('start_page.show')}
              </Button>
            {:else}
              <span class="none">{t('projects.overview.none')}</span>
            {/if}
          </li>
        {/if}
      </ul>
    {/if}

    {#if sessions.length === 0}
      <p class="hint">
        {project.folderMissing
          ? t('projects.overview.folder_missing')
          : t('projects.overview.no_sessions')}
      </p>
    {/if}
    {#if sessions.length > 0 || waitingRequests.length > 0}
      <FlightBoard label={t('projects.overview.sessions')}>
        {#snippet captions()}
          <FlapCell caption class="when" text={t('start_page.last')} length={timeLength} />
          <span class="to">{t('console.fresh.destination')}</span>
          <span class="context">{t('context.title')}</span>
          <span class="gate">
            <FlapCell caption text={t('console.fresh.status')} length={STATUS_LENGTH} />
            <span class="action"></span>
          </span>
        {/snippet}
        {#each asking as session (session.id)}{@render flight(session)}{/each}
        {#each ready as session (session.id)}{@render flight(session)}{/each}
        {#each waitingRequests as request (request.number)}
          {@const news = requestNews(request)}
          <li>
            <ListRow tag="div" class="flight request" size="two">
              <FlapCell class="when" text="" length={timeLength} />
              <div class="to">
                <span class="first">
                  <span class="reference">{request.reference}</span>
                  {@render name(request.title, () => onOpenReview(request.number))}
                </span>
                <span class="line">
                  {#if news}{news} ·
                  {/if}
                  {#if request.pipeline}{t(PIPELINE_TEXTS[request.pipeline.state])} ·
                  {/if}
                  <span class="code" title={request.sourceBranch}>{request.sourceBranch}</span>
                </span>
              </div>
              <span class="context"></span>
              <span class="gate">
                <FlapCell text={t('mr.review.to_review')} length={STATUS_LENGTH} tone="review" />
                <span class="action">
                  <Button
                    aria-label="{t('projects.overview.review')}: {request.title}"
                    onclick={() => onOpenReview(request.number)}
                  >
                    {t('projects.overview.review')}
                  </Button>
                </span>
              </span>
            </ListRow>
          </li>
        {/each}
        {#each working as session (session.id)}{@render flight(session)}{/each}
        {#each shownResting as session (session.id)}{@render flight(session)}{/each}
        {#if resting.length > SHOWN_RESTING}
          <li>
            <ListRow
              aria-expanded={unfolded === project.path}
              onclick={() => (unfolded = unfolded === project.path ? null : project.path)}
            >
              <svg
                class={['fold', { open: unfolded === project.path }]}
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
              {t('projects.overview.more_resting', { count: `${resting.length - SHOWN_RESTING}` })}
            </ListRow>
          </li>
        {/if}
      </FlightBoard>
    {/if}

    {#if !project.folderMissing}
      <div class="below">
        <div>
          <h3>{t('sessions.new.resume.title')}</h3>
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
        </div>
        <div>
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
        </div>
      </div>
    {/if}
  </section>
</DeparturePage>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
  }

  header {
    display: flex;
    flex-direction: column;
    gap: var(--space-10);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-10);
    align-items: center;
  }

  h2 {
    min-width: 0;
    margin: 0;
    font-size: var(--font-size-2xl);
  }

  /* Set like the wordmark. */
  .long {
    display: block;
    padding-right: var(--space-4);
    overflow: hidden;
    font-style: italic;
    font-weight: var(--font-weight-display);
    text-overflow: ellipsis;
    white-space: nowrap;
    letter-spacing: -0.02em;
    color: transparent;
    background: linear-gradient(
      90deg,
      var(--color-brand-primary),
      var(--color-brand-primary-end) 60%,
      var(--color-brand-highlight)
    );
    background-clip: text;
  }

  /* For a screen reader: the flaps say nothing to it. */
  .spoken {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* They wrap together when the name needs the row. */
  .do {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    margin-left: auto;
  }

  /* The branch is always there in full, the folder gives way. */
  .place {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-width: 0;
  }

  .place > :global(button) {
    flex: none;
  }

  .path {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  ul {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  /* How the repository is: what there is, its number and what to do about it. */
  .gauges {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
    gap: var(--space-8);
  }

  .gauges li {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-8) 0 var(--space-12);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .gauges span:first-child {
    flex: 1;
    min-width: 0;
    color: var(--color-text-muted);
  }

  .gauges b {
    font-family: var(--font-code);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .none {
    padding-right: var(--space-4);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .hint {
    margin: 0;
    color: var(--color-text-muted);
  }

  .first {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .name {
    min-width: 0;
    padding: 0;
    overflow: hidden;
    font: inherit;
    color: inherit;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: 0;
  }

  /* The whole row opens it. What the row holds besides lies above. */
  .name::after {
    position: absolute;
    inset: 0;
    content: '';
    border-radius: var(--radius-sm);
  }

  .name:focus-visible {
    outline: none;
  }

  .name:focus-visible::after {
    box-shadow: var(--ring) var(--color-brand-primary);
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

  .context {
    display: grid;
    flex: none;
    grid-template-columns: 1fr auto;
    gap: var(--space-4);
    width: 96px;
  }

  li .context {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    white-space: nowrap;
  }

  .bar {
    grid-column: 1 / -1;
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

  .high .percent {
    color: var(--color-signal-your-turn);
  }

  .high .fill {
    background: var(--color-signal-your-turn);
  }

  .gate {
    display: flex;
    flex: none;
    gap: var(--space-16);
    align-items: center;
  }

  .action {
    position: relative;
    z-index: 1;
    display: flex;
    justify-content: flex-end;
    width: 132px;
  }

  .fold {
    flex: none;
    color: var(--color-text-faint);
    transition: transform var(--motion-fast) var(--ease);
  }

  .fold.open {
    transform: rotate(90deg);
  }

  .below {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-32);
  }

  h3 {
    margin: 0 0 var(--space-8);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  /* With less room, what to do stands below the status. */
  @container (max-width: 1000px) {
    .gate {
      flex-direction: column;
      gap: var(--space-4);
      align-items: flex-end;
    }

    .action {
      width: auto;
    }
  }

  /* Narrower still the context is left to the session, and the lists stack. */
  @container (max-width: 760px) {
    .context {
      display: none;
    }

    .below {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-24);
    }
  }

  .rows {
    margin: 0 calc(var(--space-8) * -1);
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

  time {
    flex: none;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    white-space: nowrap;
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
