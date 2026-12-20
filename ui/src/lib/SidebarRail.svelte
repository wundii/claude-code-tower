<script lang="ts">
  // The side bar when it is collapsed: a narrow rail. Each project is a badge with its
  // initials (a click shows the project's overview, spec 0017), each session a dot in the
  // colour of its state, and the limits are rings. A click on the rings of an account asks
  // Claude Code for its values as they are now.
  import type { AccountUsage, Limit, Locale, Session } from './bridge';
  import type { Translate } from './i18n';
  import { filterProjects } from './projectFilter';
  import RailFilter from './RailFilter.svelte';
  import type { ProjectsState } from './projects.svelte';
  import type { SessionsState } from './sessions.svelte';
  import { signalOf } from './sessionSignal';
  import { resetsAt } from './usageTime';

  let {
    projects,
    sessions,
    accounts,
    locale,
    t,
    refreshing = [],
    onRefresh = () => {},
    onSessionPicked = () => {},
    query = $bindable(''),
  }: {
    projects: ProjectsState;
    sessions: SessionsState;
    accounts: AccountUsage[];
    locale: Locale;
    t: Translate;
    /** The accounts whose values are being asked for right now. */
    refreshing?: string[];
    /** The user wants the values of this account as they are now. */
    onRefresh?: (account: string) => void;
    /** The user clicked a session in the rail. */
    onSessionPicked?: () => void;
    /** Only what fits this text is shown. */
    query?: string;
  } = $props();

  const listed = $derived(
    filterProjects(
      projects.list,
      (path) => sessions.ofProject(path),
      query,
      t('sessions.untitled'),
    ),
  );

  /** From here on a ring warns that the limit is close. */
  const HIGH_PERCENT = 80;
  /** The length of a ring's line, for a radius of 15. */
  const RING = 2 * Math.PI * 15;

  /** Two letters that stand for the project: of its first two words, or its first two. */
  function initials(name: string): string {
    const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const letters =
      words.length > 1 ? words[0]!.charAt(0) + words[1]!.charAt(0) : (words[0] ?? name).slice(0, 2);

    return letters.toUpperCase();
  }

  /** Shows the overview of the project in the place of the console. */
  function showOverview(projectPath: string) {
    sessions.deselect();
    projects.select(projectPath);
  }

  function showsOverview(projectPath: string): boolean {
    return sessions.selected === null && projectPath === projects.selectedPath;
  }

  function pick(session: Session) {
    projects.select(session.projectPath);
    void sessions.select(session.id);
    onSessionPicked();
  }

  function rings(usage: AccountUsage): { name: string; limit: Limit }[] {
    const all = [
      { name: t('usage.five_hour'), limit: usage.fiveHour },
      { name: t('usage.seven_day'), limit: usage.sevenDay },
    ];

    return all.flatMap(({ name, limit }) => (limit ? [{ name, limit }] : []));
  }
</script>

<div class="rail">
  <div class="projects">
    {#each listed as { project, sessions: ofProject } (project.path)}
      <div class="project">
        <button
          type="button"
          class="badge"
          class:selected={project.path === projects.selectedPath}
          aria-current={showsOverview(project.path) ? 'true' : undefined}
          class:missing={project.folderMissing}
          aria-label={project.name}
          title={project.name}
          onclick={() => showOverview(project.path)}
        >
          {initials(project.name)}
        </button>
        {#each ofProject as session (session.id)}
          {@const title = session.title ?? t('sessions.untitled')}
          <button
            type="button"
            class="session {signalOf(session)}"
            class:pinned={session.pinned}
            class:muted={session.muted}
            aria-label={title}
            aria-current={session.id === sessions.selectedId ? 'true' : undefined}
            {title}
            onclick={() => pick(session)}
          >
            <span class="dot" aria-hidden="true"></span>
            {#if session.pinned}
              <svg class="pin" aria-hidden="true" width="7" height="9" viewBox="0 0 10 12">
                <path
                  d="M3 1h4l-.5 3.5L8.5 7h-7l2-2.5L3 1Z"
                  fill="currentColor"
                  stroke="currentColor"
                  stroke-linejoin="round"
                />
                <path d="M5 7v4" stroke="currentColor" stroke-linecap="round" />
              </svg>
            {/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>

  {#if projects.list.length > 0}
    <RailFilter bind:query found={listed} {t} onProject={showOverview} onSession={pick} />
  {/if}

  <div class="usage">
    {#each accounts as usage (usage.account)}
      <!-- The whole group takes the click. The button with the name is the same for the
           keyboard and for screen readers, so the rings keep their own meaning. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <div
        class="account"
        class:refreshing={refreshing.includes(usage.account)}
        role="group"
        aria-label={usage.account}
        onclick={() => onRefresh(usage.account)}
      >
        <button
          type="button"
          class="name"
          aria-label={t('usage.refresh', { account: usage.account })}
          aria-busy={refreshing.includes(usage.account)}
          title={usage.account}
        >
          {usage.account}
        </button>
        {#each rings(usage) as { name, limit } (name)}
          {@const when = resetsAt(limit, locale)}
          <!-- Screen readers hear what the bars of the open sidebar say. The tooltip leaves out
               the percent, which stands in the ring, but names the limit, which does not. -->
          {@const spoken = t('usage.spoken', {
            limit: name,
            percent: `${limit.usedPercent}`,
            when,
          })}
          <div
            class="ring"
            class:high={limit.usedPercent >= HIGH_PERCENT}
            role="meter"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={limit.usedPercent}
            aria-label={spoken}
            title={`${name}: ${t('usage.resets', { when })}`}
          >
            <svg aria-hidden="true" width="38" height="38" viewBox="0 0 38 38">
              <circle class="track" cx="19" cy="19" r="15" />
              <circle
                class="used"
                cx="19"
                cy="19"
                r="15"
                stroke-dasharray="{(Math.min(limit.usedPercent, 100) / 100) * RING} {RING}"
              />
            </svg>
            <span class="percent">{limit.usedPercent}</span>
          </div>
        {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  .rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-10);
    height: 100%;
    padding: var(--space-10) 0 var(--space-12);
  }

  button {
    padding: 0;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .projects {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-16);
    align-items: center;
    width: 100%;
    min-height: 0;
    padding-top: var(--space-4);
    overflow-y: auto;
    scrollbar-width: none;
  }

  .project {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    align-items: center;
  }

  .badge {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-bold);
    letter-spacing: 0.02em;
    color: var(--color-text-normal);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    transition:
      border-color var(--motion-fast) var(--ease),
      color var(--motion-fast) var(--ease);
  }

  .badge:hover {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  .badge.selected {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-primary) 22%, var(--color-surface-raised));
    border-color: var(--color-brand-primary);
  }

  .badge.missing {
    opacity: var(--opacity-muted);
  }

  .session {
    --state: var(--color-signal-ended);

    position: relative;
    display: grid;
    place-items: center;
    width: 26px;
    height: 20px;
    border-radius: var(--radius-md);
  }

  /* The small pin beside the dot of a pinned session. */
  .pin {
    position: absolute;
    top: 1px;
    right: 1px;
    color: var(--color-text-muted);
  }

  /* A muted session does not ask for attention: its dot has no colour and no glow. */
  .session.muted {
    --state: var(--color-text-muted);
  }

  .session.muted .dot {
    box-shadow: none;
    opacity: var(--opacity-muted);
  }

  .session.working {
    --state: var(--color-signal-working);
  }

  .session.yourTurn {
    --state: var(--color-signal-your-turn);
  }

  .session.needsYou {
    --state: var(--color-signal-needs-you);
  }

  .session.inTerminal,
  .session.background {
    --state: var(--color-signal-background);
  }

  .session:hover,
  .session[aria-current='true'] {
    background: color-mix(in srgb, var(--state) var(--tint-selected), transparent);
  }

  .dot {
    width: 9px;
    height: 9px;
    background: var(--state);
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) color-mix(in srgb, var(--state) var(--tint-strong), transparent);
  }

  .session.resting .dot {
    box-shadow: none;
  }

  /* A session that works and is not on screen: a ring of light keeps leaving its dot, like
     the light that runs through its row in the open list. */
  .session.working:not(.muted, [aria-current='true'], :hover)::after {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    width: 9px;
    height: 9px;
    margin: auto;
    content: '';
    border: 1.5px solid var(--state);
    border-radius: var(--radius-full);
    animation: ripple var(--motion-breath) var(--ease) infinite;
    pointer-events: none;
  }

  @keyframes ripple {
    from {
      opacity: 1;
      transform: scale(1);
    }

    to {
      opacity: 0;
      transform: scale(2.6);
    }
  }

  .usage {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--space-8);
    align-items: center;
    padding-top: var(--space-10);
    border-top: 1px solid var(--color-surface-line);
  }

  /* The name of the account the rings below it belong to. */
  .account {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    align-items: center;
    width: 44px;
    cursor: pointer;
  }

  .account:hover .name {
    color: var(--color-text-normal);
  }

  /* While Claude Code is asked, the rings breathe. */
  .refreshing .ring {
    animation: asking var(--motion-pulse) ease-in-out infinite;
  }

  @keyframes asking {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  .account:not(:first-child) {
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-surface-line);
  }

  .name {
    max-width: 100%;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ring {
    --used: var(--color-brand-secondary-end);

    position: relative;
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
  }

  .ring.high {
    --used: var(--color-brand-primary);
  }

  .ring svg {
    position: absolute;
    inset: 0;
    transform: rotate(-90deg);
  }

  circle {
    fill: none;
    stroke-width: 3.5;
  }

  .track {
    stroke: var(--color-surface-line);
  }

  .used {
    stroke: var(--used);
    stroke-linecap: round;
    transition: stroke-dasharray var(--motion-slow) var(--ease);
  }

  .percent {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  @media (prefers-reduced-motion: reduce) {
    .used {
      transition: none;
    }

    .session.working::after {
      display: none;
    }

    /* Without motion the rings stay dimmed until the answer is here. */
    .refreshing .ring {
      opacity: var(--opacity-muted);
      animation: none;
    }
  }
</style>
