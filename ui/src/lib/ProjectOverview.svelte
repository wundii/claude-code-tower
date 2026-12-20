<script lang="ts">
  // A project at a glance, in the place of the console (spec 0017): its sessions as cards,
  // its branch and stashes, its latest changes and the earlier sessions that can be taken up.
  import type { Locale, Project, ResumableSession, Session } from './bridge';
  import type { FileConflictsState } from './fileConflicts.svelte';
  import type { Translate } from './i18n';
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
    locale,
    t,
    onOpenSession,
    onResume,
    onNewSession,
    onTimeline,
    onStashes,
    onGitLog,
  }: {
    project: Project;
    /** The sessions of the project, in the order of the side bar. */
    sessions: Session[];
    /** The latest changes and the earlier sessions of the project. */
    overview: ProjectOverviewState;
    /** Which sessions write to the same files as another one. */
    conflicts: FileConflictsState;
    locale: Locale;
    t: Translate;
    /** Shows the session in the console. */
    onOpenSession: (session: Session) => void;
    /** Takes up an earlier session of the project's folder. */
    onResume: (session: ResumableSession) => void;
    onNewSession: () => void;
    onTimeline: () => void;
    onStashes: () => void;
    /** Opens the branches and the history of the project. */
    onGitLog: () => void;
  } = $props();

  const dateTime = $derived(
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
  );

  /**
   * What a session has been doing, for a block that has no suggestion to show (S8): when it
   * was last active and how many files it changed. Empty if neither is known.
   */
  function activityText(session: Session): string {
    const activity = overview.activity.find((entry) => entry.sessionId === session.id);
    if (!activity) return '';

    const parts: string[] = [];
    if (activity.lastActiveSeconds != null) {
      const when = dateTime.format(activity.lastActiveSeconds * 1000);
      parts.push(t('projects.overview.last_active', { when }));
    }
    if (activity.changedFiles > 0) {
      parts.push(t('projects.overview.changed_files', { count: `${activity.changedFiles}` }));
    }

    return parts.join(' · ');
  }
</script>

<section class="overview" aria-label={t('projects.overview.label', { name: project.name })}>
  <header>
    <h2>{project.name}</h2>
    {#if project.branch != null}
      <button
        type="button"
        class="branch"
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
      </button>
    {/if}
    {#if project.folderMissing}
      <span class="badge">{t('projects.folder_missing')}</span>
    {/if}
    <span class="spacer"></span>
    {#if project.stashes > 0}
      <button type="button" class="quiet" onclick={onStashes}>
        {t('stashes.open', { count: `${project.stashes}` })}
      </button>
    {/if}
    <button type="button" class="quiet" onclick={onTimeline}>{t('timeline.open')}</button>
    {#if !project.folderMissing}
      <button type="button" class="primary" onclick={onNewSession}>
        {t('sessions.new.open')}
      </button>
    {/if}
  </header>
  <p class="path">{project.path}</p>

  <h3>{t('projects.overview.sessions')}</h3>
  {#if sessions.length === 0}
    <p class="note">
      {project.folderMissing
        ? t('projects.overview.folder_missing')
        : t('projects.overview.no_sessions')}
    </p>
  {:else}
    <ul class="cards">
      {#each sessions as session (session.id)}
        {@const signal = signalOf(session)}
        {@const percent = contextPercent(session.details)}
        {@const cost = costText(session.details, locale)}
        {@const conflict = conflictText(conflicts, session, t)}
        <li>
          <button
            type="button"
            class="card {signal}"
            class:muted={session.muted}
            onclick={() => onOpenSession(session)}
          >
            <span class="top">
              <span class="dot" aria-hidden="true"></span>
              {#if session.pinned}
                <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
              {/if}
              <span class="title">{session.title ?? t('sessions.untitled')}</span>
              <span class="state">
                {#if conflict !== null}
                  <SessionMark
                    kind="conflict"
                    label={t('sessions.conflict_mark')}
                    title={conflict}
                  />
                {/if}
                {#if session.muted}
                  <SessionMark kind="muted" label={t('sessions.mute.mark')} />
                {/if}
                {t(signalText(signal))}
              </span>
            </span>
            {#if session.suggestion}
              <span class="line">
                {t('projects.overview.suggestion', { text: session.suggestion })}
              </span>
            {:else if activityText(session) !== ''}
              <span class="line">{activityText(session)}</span>
            {/if}
            <span class="figures">
              {#if session.details.model}
                <span>{modelName(session.details.model)}</span>
              {/if}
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
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if !project.folderMissing}
    <div class="columns">
      <div>
        <h3>{t('projects.overview.changes')}</h3>
        {#if overview.loading}
          <p class="note">{t('projects.overview.loading')}</p>
        {:else if overview.changes.length === 0}
          <p class="note">{t('projects.overview.no_changes')}</p>
        {:else}
          <ul class="rows">
            {#each overview.changes as entry, index (index)}
              {@const kind = TIMELINE_KINDS[entry.event.kind]}
              {@const at = entry.event.atSeconds}
              <li class="change {kind.tone}">
                <time>{at != null ? dateTime.format(at * 1000) : ''}</time>
                <span class="what">
                  <span class="kind">{t(kind.text)}</span>
                  <span class="subject" title={entry.event.subject}>
                    {isFileChange(entry.event.kind)
                      ? pathInProject(entry.event.subject, project.path)
                      : entry.event.subject}
                  </span>
                  <span class="by">{entry.sessionTitle ?? t('sessions.untitled')}</span>
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <div>
        <h3>{t('sessions.new.resume.title')}</h3>
        {#if overview.loading}
          <p class="note">{t('projects.overview.loading')}</p>
        {:else if overview.resumable.length === 0}
          <p class="note">{t('sessions.new.resume.empty')}</p>
        {:else}
          <ul class="rows">
            {#each overview.resumable as earlier (earlier.sessionId)}
              <li>
                <button
                  type="button"
                  class="earlier"
                  disabled={earlier.runningOutside}
                  onclick={() => onResume(earlier)}
                >
                  <span class="title">{earlier.title}</span>
                  {#if earlier.runningOutside}
                    <span class="badge">{t('sessions.new.running_outside')}</span>
                  {/if}
                  <time>{dateTime.format(earlier.lastActiveSeconds * 1000)}</time>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .overview {
    max-width: 1040px;
    padding: var(--space-24) var(--space-24) var(--space-32);
  }

  button {
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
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

  .branch {
    display: flex;
    align-items: center;
    gap: var(--space-6);
    padding: var(--space-2) var(--space-8);
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-brand-secondary-end);
    background: none;
    border: 1px solid
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-line), transparent);
    border-radius: var(--radius-full);
    cursor: pointer;
  }

  .branch:hover {
    background: color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-soft), transparent);
  }

  .badge {
    flex: none;
    padding: 1px var(--space-8);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
  }

  .quiet {
    height: 28px;
    padding: 0 var(--space-12);
    color: var(--color-text-normal);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-md);
  }

  .quiet:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-primary);
  }

  .primary {
    height: 30px;
    padding: 0 var(--space-16);
    font-weight: var(--font-weight-bold);
    color: var(--color-surface-ink);
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary),
      var(--color-brand-secondary-end)
    );
    border-radius: var(--radius-lg);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-line), transparent);
  }

  .path {
    margin: var(--space-4) 0 0;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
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

  .note {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--color-text-muted);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    /* Every block is as high as the highest one, in whatever row it stands. */
    grid-auto-rows: 1fr;
    gap: var(--space-12);
  }

  .card {
    --state: var(--color-signal-ended);

    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    width: 100%;
    height: 100%;
    /* Room for the title, a line and the figures, so a block with little to say is not
       smaller than one with all three. */
    min-height: 96px;
    padding: var(--space-12) var(--space-16);
    text-align: left;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-left: 3px solid var(--state);
    border-radius: var(--radius-lg);
    transition:
      background var(--motion-fast) var(--ease),
      border-color var(--motion-fast) var(--ease);
  }

  .card:hover {
    background: var(--color-surface-raised);
    border-top-color: var(--color-surface-line-strong);
    border-right-color: var(--color-surface-line-strong);
    border-bottom-color: var(--color-surface-line-strong);
  }

  .card.working {
    --state: var(--color-signal-working);
  }

  .card.yourTurn {
    --state: var(--color-signal-your-turn);
  }

  .card.needsYou {
    --state: var(--color-signal-needs-you);

    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-signal-needs-you) var(--tint-soft), transparent);
  }

  .card.inTerminal,
  .card.background {
    --state: var(--color-signal-background);
  }

  /* A muted session does not ask for attention: no colour of its state, no glow. */
  .card.muted {
    --state: var(--color-text-muted);

    box-shadow: none;
  }

  .top {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    background: var(--state);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) var(--state);
  }

  .card.resting .dot,
  .card.muted .dot {
    box-shadow: none;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card .title {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .state {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--state);
  }

  .line {
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .figures {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    min-height: 16px;
    margin-top: auto;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  .context {
    display: flex;
    align-items: center;
    gap: var(--space-6);
  }

  .bar {
    width: 54px;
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

  .cost {
    margin-left: auto;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: var(--space-32);
  }

  .rows li {
    border-bottom: 1px solid var(--color-surface-line);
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

    display: grid;
    grid-template-columns: 132px minmax(0, 1fr);
    gap: var(--space-10);
    align-items: baseline;
    padding: var(--space-6) 0;
    font-size: var(--font-size-sm);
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

  .what {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-8);
    align-items: baseline;
    min-width: 0;
  }

  .kind {
    color: var(--tone);
  }

  .subject {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-sm);
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .by {
    width: 100%;
    overflow: hidden;
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .earlier {
    display: flex;
    align-items: baseline;
    gap: var(--space-10);
    width: 100%;
    padding: var(--space-8) var(--space-6);
    font-size: var(--font-size-sm);
    text-align: left;
    border-radius: var(--radius-md);
  }

  .earlier:hover:not(:disabled) {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .earlier:disabled {
    color: var(--color-text-muted);
    cursor: not-allowed;
  }
</style>
