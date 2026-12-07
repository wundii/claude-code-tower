<script lang="ts">
  // The side bar's content: the projects and the sessions of each.
  import EmptyState from './EmptyState.svelte';
  import PopupMenu, { type MenuItem } from './PopupMenu.svelte';
  import type { Project, Session } from './bridge';
  import type { FileConflictsState } from './fileConflicts.svelte';
  import type { Translate } from './i18n';
  import type { ProjectsState } from './projects.svelte';
  import type { SessionsState } from './sessions.svelte';
  import { signalOf, type SessionSignal } from './sessionSignal';

  let {
    projects,
    sessions,
    t,
    onNewSession,
    onStashes,
    onTimeline,
    onSessionTimeline,
    onSessionFiles,
    conflicts,
  }: {
    projects: ProjectsState;
    sessions: SessionsState;
    t: Translate;
    onNewSession: (project: Project) => void;
    onStashes: (project: Project) => void;
    onTimeline: (project: Project) => void;
    onSessionTimeline: (session: Session) => void;
    onSessionFiles: (session: Session) => void;
    /** Which sessions write to the same files as another one. */
    conflicts: FileConflictsState;
  } = $props();

  /** The names of the sessions that write to the same files as this one, or `null`. */
  function conflictText(session: Session): string | null {
    const conflict = conflicts.of(session.id);
    if (conflict === null) return null;

    const names = conflict.others.map((other) => other.title ?? t('sessions.untitled'));
    return t('sessions.conflict', { sessions: names.join(', ') });
  }

  function stateText(signal: SessionSignal): string {
    switch (signal) {
      case 'background':
        return t('sessions.state.background');
      case 'resting':
        return t('sessions.state.resting');
      case 'working':
        return t('sessions.state.working');
      case 'yourTurn':
        return t('sessions.state.your_turn');
      case 'needsYou':
        return t('sessions.state.needs_you');
      case 'inTerminal':
        return t('sessions.state.in_terminal');
    }
  }

  // Which session's name is being typed, and what stands in the field. Only for display:
  // the core keeps the name.
  let renamingId = $state<string | null>(null);
  let newName = $state('');

  function startRename(session: Session) {
    renamingId = session.id;
    newName = session.title ?? '';
  }

  function finishRename(keep: boolean) {
    const id = renamingId;
    if (id === null) return;

    renamingId = null;
    if (keep) void sessions.rename(id, newName);
  }

  function sessionItems(session: Session): MenuItem[] {
    const title = session.title ?? t('sessions.untitled');

    return [
      {
        label: t('sessions.rename.open'),
        ariaLabel: t('sessions.rename.label', { title }),
        run: () => startRename(session),
      },
      {
        label: session.pinned ? t('sessions.pin.off') : t('sessions.pin.on'),
        run: () => void sessions.pin(session.id, !session.pinned),
      },
      {
        label: session.muted ? t('sessions.mute.off') : t('sessions.mute.on'),
        run: () => void sessions.mute(session.id, !session.muted),
      },
      { label: t('timeline.open'), run: () => onSessionTimeline(session) },
      { label: t('files.open'), run: () => onSessionFiles(session) },
      {
        label: t('sessions.close.yes'),
        ariaLabel: t('sessions.close.label', { title }),
        danger: true,
        run: () => void sessions.close(session.id),
      },
    ];
  }

  function menuItems(project: Project): MenuItem[] {
    return [
      {
        label: t('sessions.new.open'),
        ariaLabel: `${t('sessions.new.open')}: ${project.name}`,
        // Nothing can be started in a folder that is gone (spec 0001, P5).
        disabled: project.folderMissing,
        run: () => onNewSession(project),
      },
      { label: t('timeline.open'), run: () => onTimeline(project) },
      // A project without stashes has nothing to look at.
      ...(project.stashes > 0
        ? [
            {
              label: t('stashes.open', { count: `${project.stashes}` }),
              run: () => onStashes(project),
            },
          ]
        : []),
      {
        label: t('projects.remove', { name: project.name }),
        danger: true,
        run: () => void projects.remove(project.path),
      },
    ];
  }

  let list = $state<HTMLDivElement>();
  // Where the selected session's row sits, so the selection can glide to it.
  let marker = $state<{ top: number; height: number } | null>(null);

  $effect(() => {
    void sessions.selectedId;
    void sessions.list;
    void projects.list;

    const row = list?.querySelector<HTMLElement>('.session[aria-current="true"]');
    if (!list || !row) {
      marker = null;
      return;
    }

    const rowBox = row.getBoundingClientRect();
    marker = { top: rowBox.top - list.getBoundingClientRect().top, height: rowBox.height };
  });
</script>

{#if projects.list.length === 0}
  <div class="card">
    <EmptyState title={t('projects.empty.title')} hint={t('projects.empty.hint')} />
    <button class="primary" type="button" onclick={() => projects.addFromDialog()}>
      {t('projects.add')}
    </button>
  </div>
{:else}
  <div class="list" bind:this={list}>
    {#if marker}
      <div
        class="marker"
        aria-hidden="true"
        style:top="{marker.top}px"
        style:height="{marker.height}px"
      ></div>
    {/if}

    {#each projects.list as project (project.path)}
      <section>
        <div class="row">
          <button
            class="project"
            type="button"
            title={project.path}
            aria-current={project.path === projects.selectedPath}
            onclick={() => projects.select(project.path)}
          >
            <span class="name">{project.name}</span>
            {#if project.folderMissing}
              <span class="badge">{t('projects.folder_missing')}</span>
            {/if}
          </button>
          <PopupMenu
            label={t('projects.menu', { name: project.name })}
            items={menuItems(project)}
          />
        </div>

        {#if sessions.ofProject(project.path).length > 0}
          <ul>
            {#each sessions.ofProject(project.path) as session (session.id)}
              <li>
                {#if session.id === renamingId}
                  <form
                    class="session {signalOf(session)}"
                    onsubmit={(event) => {
                      event.preventDefault();
                      finishRename(true);
                    }}
                  >
                    <span class="dot" aria-hidden="true"></span>
                    <!-- Leaving the field keeps what was typed, like pressing Enter. -->
                    <input
                      class="new-name"
                      aria-label={t('sessions.rename.field')}
                      bind:value={newName}
                      {@attach (field) => {
                        field.focus();
                        field.select();
                      }}
                      onblur={() => finishRename(true)}
                      onkeydown={(event) => {
                        if (event.key === 'Escape') finishRename(false);
                      }}
                    />
                  </form>
                {:else}
                  <button
                    class="session {signalOf(session)}"
                    class:muted={session.muted}
                    type="button"
                    aria-current={session.id === sessions.selectedId}
                    onclick={() => {
                      projects.select(project.path);
                      void sessions.select(session.id);
                    }}
                    ondblclick={() => startRename(session)}
                  >
                    <span class="dot" aria-hidden="true"></span>
                    <span class="named">
                      {#if session.pinned}
                        <svg
                          class="mark"
                          role="img"
                          aria-label={t('sessions.pin.mark')}
                          width="10"
                          height="12"
                          viewBox="0 0 10 12"
                          fill="none"
                        >
                          <title>{t('sessions.pin.mark')}</title>
                          <path
                            d="M3 1h4l-.5 3.5L8.5 7h-7l2-2.5L3 1Z"
                            fill="currentColor"
                            stroke="currentColor"
                            stroke-linejoin="round"
                          />
                          <path d="M5 7v4" stroke="currentColor" stroke-linecap="round" />
                        </svg>
                      {/if}
                      <span class="title">{session.title ?? t('sessions.untitled')}</span>
                    </span>
                    <span class="state">
                      {#if conflictText(session) !== null}
                        <!-- The names of the other sessions stand in the tooltip only, so
                             that a row is named after its own session alone. -->
                        <span
                          class="conflict"
                          role="img"
                          aria-label={t('sessions.conflict_mark')}
                          title={conflictText(session)}
                        >
                          <svg
                            aria-hidden="true"
                            width="12"
                            height="12"
                            viewBox="0 0 12 12"
                            fill="none"
                          >
                            <path
                              d="M6 1.5 11 10.5H1L6 1.5Z"
                              stroke="currentColor"
                              stroke-linejoin="round"
                            />
                            <path
                              d="M6 5v2.5M6 9v.2"
                              stroke="currentColor"
                              stroke-linecap="round"
                            />
                          </svg>
                        </span>
                      {/if}
                      {#if session.muted}
                        <svg
                          class="mark"
                          role="img"
                          aria-label={t('sessions.mute.mark')}
                          width="12"
                          height="12"
                          viewBox="0 0 12 12"
                          fill="none"
                        >
                          <title>{t('sessions.mute.mark')}</title>
                          <path
                            d="M3 8.5v-3a3 3 0 0 1 6 0v3l1 1H2l1-1ZM5 11h2"
                            stroke="currentColor"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                          />
                          <path d="M1.5 1.5l9 9" stroke="currentColor" stroke-linecap="round" />
                        </svg>
                      {/if}
                      {stateText(signalOf(session))}
                    </span>
                  </button>
                {/if}
                {#if session.id !== renamingId}
                  <span class="session-menu">
                    <PopupMenu
                      label={t('sessions.menu', { title: session.title ?? t('sessions.untitled') })}
                      items={sessionItems(session)}
                    />
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<style>
  button {
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 16px;
    margin: 8px;
    padding: 18px;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: 10px;
  }

  .primary {
    align-self: flex-start;
    min-height: 36px;
    padding: 0 16px;
    font-weight: 700;
    color: var(--color-surface-ink);
    background: linear-gradient(
      90deg,
      var(--color-brand-secondary),
      var(--color-brand-secondary-end)
    );
    border-radius: 8px;
    box-shadow: 0 0 18px color-mix(in srgb, var(--color-brand-secondary-end) 50%, transparent);
  }

  .list {
    position: relative;
  }

  /* The selection: one lit bar that glides from row to row. */
  .marker {
    position: absolute;
    right: 0;
    left: 0;
    border-radius: 6px;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) 42%, transparent),
      color-mix(in srgb, var(--color-brand-primary-end) 16%, transparent)
    );
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--color-brand-primary) 85%, transparent),
      0 0 16px color-mix(in srgb, var(--color-brand-primary) 45%, transparent);
    transition:
      top 300ms cubic-bezier(0.3, 0.9, 0.3, 1),
      height 300ms;
    pointer-events: none;
  }

  section {
    margin-bottom: 14px;
  }

  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 0 0 8px;
  }

  .project {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 100%;
    padding: 0;
    text-align: left;
    border-radius: 5px;
  }

  .name {
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .project:hover .name,
  .project[aria-current='true'] .name {
    color: var(--color-text-strong);
  }

  .badge {
    flex: none;
    padding: 1px 7px;
    font-size: 11px;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: 999px;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    margin-top: 2px;
  }

  .session {
    --state: var(--color-signal-ended);

    position: relative;
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 32px;
    /* On the right the session's menu has its place. */
    padding: 0 32px 0 22px;
    text-align: left;
    color: var(--color-text-normal);
    border-radius: 6px;
  }

  .session.resting {
    color: var(--color-text-muted);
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

  .session:hover:not([aria-current='true']) {
    background: var(--color-surface-hover);
  }

  .session[aria-current='true'] {
    color: var(--color-text-strong);
  }

  /* A light runs through the row of a session that works and is not on screen. */
  .session.working:not([aria-current='true'], :hover) {
    background: linear-gradient(
      90deg,
      transparent 0%,
      color-mix(in srgb, var(--color-signal-working) 16%, transparent) 50%,
      transparent 100%
    );
    background-size: 200% 100%;
    animation: flow 2400ms linear infinite;
  }

  @keyframes flow {
    to {
      background-position: 200% 0;
    }
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--state);
    box-shadow: 0 0 10px var(--state);
    transition:
      background 500ms,
      box-shadow 500ms;
  }

  .named {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .state {
    display: flex;
    align-items: center;
    gap: 5px;
    font-family: var(--font-code);
    font-size: 11px;
    color: var(--state);
    transition: color 500ms;
  }

  /* The small pin and the sign of a muted session. */
  .mark {
    flex: none;
    color: var(--color-text-muted);
  }

  /* Another session writes to the same files. */
  .conflict {
    flex: none;
    display: grid;
    color: var(--color-brand-highlight);
  }

  /* A muted session does not ask for attention: no colour of its state, no glow, no light. */
  .session.muted {
    --state: var(--color-text-muted);
  }

  .session.muted .dot {
    box-shadow: none;
    opacity: 0.6;
  }

  .session.muted.working:not([aria-current='true'], :hover) {
    background: none;
    animation: none;
  }

  /* Closing a session: the button lies over the state and shows when the row is pointed at
     or reached by keyboard. */
  /* The session's menu sits on the row's right edge; it is quiet until the row is pointed at. */
  .session-menu {
    position: absolute;
    top: 3px;
    /* In one line with the project's menu above. */
    right: 0;
    opacity: 0.45;
    transition: opacity 140ms ease;
  }

  li:hover .session-menu,
  .session-menu:focus-within {
    opacity: 1;
  }

  form.session {
    grid-template-columns: 10px minmax(0, 1fr);
  }

  .new-name {
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    font: inherit;
    color: var(--color-text-strong);
    background: var(--color-surface-ink);
    border: 1px solid var(--color-brand-secondary);
    border-radius: 5px;
    outline: none;
  }
</style>
