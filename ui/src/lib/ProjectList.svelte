<script lang="ts">
  // The side bar's content: the projects and the sessions of each. A project can be collapsed
  // to its own row; a click on its name shows its overview (spec 0017).
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import TextField from './TextField.svelte';
  import EmptyState from './EmptyState.svelte';
  import ListRow from './ListRow.svelte';
  import PopupMenu, { type MenuItem } from './PopupMenu.svelte';
  import type { Project, Session } from './bridge';
  import { CollapsedProjectsState } from './collapsedProjects.svelte';
  import type { FileConflictsState } from './fileConflicts.svelte';
  import type { Translate } from './i18n';
  import type { ProjectsState } from './projects.svelte';
  import type { SessionsState } from './sessions.svelte';
  import SessionMark from './SessionMark.svelte';
  import { conflictText, signalOf, signalText } from './sessionSignal';
  import { filterProjects, isFiltering } from './projectFilter';
  import { DRAG_THRESHOLD, insertionIndex, positionAfterMove } from './projectDrag';

  let {
    projects,
    sessions,
    t,
    onNewSession,
    onStashes,
    onTimeline,
    onSessionTimeline,
    onSessionFiles,
    onSessionPicked = () => {},
    conflicts,
    collapsed = new CollapsedProjectsState(),
    query = '',
  }: {
    projects: ProjectsState;
    sessions: SessionsState;
    t: Translate;
    onNewSession: (project: Project) => void;
    onStashes: (project: Project) => void;
    onTimeline: (project: Project) => void;
    onSessionTimeline: (session: Session) => void;
    onSessionFiles: (session: Session) => void;
    /** The user clicked a session in the list. */
    onSessionPicked?: () => void;
    /** Which sessions write to the same files as another one. */
    conflicts: FileConflictsState;
    /** Which projects show their own row only. */
    collapsed?: CollapsedProjectsState;
    /** Only what fits this text is listed, also from collapsed projects. */
    query?: string;
  } = $props();

  const filtering = $derived(isFiltering(query));
  const listed = $derived(
    filterProjects(
      projects.list,
      (path) => sessions.ofProject(path),
      query,
      t('sessions.untitled'),
    ),
  );

  /** Whether the sessions of the project are hidden. A filter shows what it finds. */
  function isFolded(projectPath: string): boolean {
    return !filtering && collapsed.has(projectPath);
  }

  // A project that is being dragged to another place (spec 0017, Z4). Only for display: the
  // new place goes to the core when the project is let go.
  let drag = $state<{
    path: string;
    from: number;
    startY: number;
    /** The pointer has moved far enough for a drag, not a click. */
    moving: boolean;
    /** Before which project it would land; `projects.list.length` is after the last. */
    before: number;
  } | null>(null);
  /** A drag just ended on the project's name: the click that follows is not meant. */
  let dragJustEnded = false;

  function sectionRows(): HTMLElement[] {
    return [...(list?.querySelectorAll<HTMLElement>(':scope > section') ?? [])];
  }

  function startDrag(event: PointerEvent, project: Project, from: number) {
    // Among the projects a filter leaves, no place can be told.
    if (event.button !== 0 || filtering) return;

    drag = { path: project.path, from, startY: event.clientY, moving: false, before: from };
  }

  function followDrag(event: PointerEvent) {
    if (drag === null) return;
    if (!drag.moving) {
      if (Math.abs(event.clientY - drag.startY) < DRAG_THRESHOLD) return;
      drag.moving = true;
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    }

    const rows = sectionRows().map((row) => {
      const box = row.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    });
    drag.before = insertionIndex(event.clientY, rows);
  }

  function endDrag() {
    if (drag === null) return;
    const { path, from, moving, before } = drag;
    drag = null;
    if (!moving) return;

    dragJustEnded = true;
    const position = positionAfterMove(from, before);
    if (position !== from) void projects.move(path, position);
  }

  function cancelDrag(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !drag?.moving) return;

    event.stopPropagation();
    drag = null;
    dragJustEnded = true;
  }

  /** Alt with an arrow key moves the project one place up or down. */
  function moveByKey(event: KeyboardEvent, project: Project, from: number) {
    if (filtering || !event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown'))
      return;

    event.preventDefault();
    const position = event.key === 'ArrowUp' ? from - 1 : from + 1;
    if (position < 0 || position >= projects.list.length) return;

    void projects.move(project.path, position);
  }

  /** Where the line stands that shows where a dragged project would land, within the list. */
  const dropLine = $derived.by(() => {
    if (drag === null || !drag.moving || list === undefined) return null;
    const rows = sectionRows();
    if (rows.length === 0) return null;

    const top = list.getBoundingClientRect().top;
    const row = rows[drag.before];
    const last = rows[rows.length - 1];
    // A section has space below it; the line stands in the middle of that gap.
    const y =
      row !== undefined
        ? row.getBoundingClientRect().top - 7
        : (last?.getBoundingClientRect().bottom ?? 0) + 2;

    return y - top;
  });

  /** Shows the overview of the project in the place of the console. */
  function showOverview(project: Project) {
    sessions.deselect();
    projects.select(project.path);
  }

  /** The overview of this project is what the window shows. */
  function showsOverview(project: Project): boolean {
    return sessions.selected === null && project.path === projects.selectedPath;
  }

  /** The row of the project carries the selection: its overview is shown, or the session
   *  that is shown lies in it and is hidden because the project is collapsed. */
  function isMarked(project: Project): boolean {
    if (showsOverview(project)) return true;

    return sessions.selected?.projectPath === project.path && isFolded(project.path);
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
      {
        label: t('projects.open_folder'),
        ariaLabel: `${t('projects.open_folder')}: ${project.name}`,
        disabled: project.folderMissing,
        run: () => void projects.openFolder(project.path),
      },
      {
        label: t('projects.open_terminal'),
        ariaLabel: `${t('projects.open_terminal')}: ${project.name}`,
        disabled: project.folderMissing,
        run: () => void projects.openTerminal(project.path),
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
  // Where the row that carries the selection sits, so the selection can glide to it.
  let marker = $state<{ top: number; height: number } | null>(null);

  $effect(() => {
    void sessions.selectedId;
    void sessions.list;
    void projects.selectedPath;
    // Every project is asked, so that collapsing any of them moves the selection along.
    for (const { project } of listed) void isFolded(project.path);

    const row = list?.querySelector<HTMLElement>(
      '.session[aria-current="true"], .row[data-marked]',
    );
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
    <Button
      class="add-project"
      variant="primary"
      size="lg"
      onclick={() => projects.addFromDialog()}
    >
      {t('projects.add')}
    </Button>
  </div>
{:else}
  <div class="list" bind:this={list}>
    {#if marker}
      <div
        class="marker"
        aria-hidden="true"
        style:transform="translateY({marker.top}px)"
        style:height="{marker.height}px"
      ></div>
    {/if}

    {#if dropLine !== null}
      <div class="drop-line" aria-hidden="true" style:top="{dropLine}px"></div>
    {/if}

    {#each listed as { project, sessions: ofProject } (project.path)}
      {@const index = projects.list.indexOf(project)}
      {@const isCollapsed = ofProject.length > 0 && isFolded(project.path)}
      <section class:dragged={drag?.moving && drag.path === project.path}>
        <div class="row" data-marked={isMarked(project) ? '' : undefined}>
          {#if ofProject.length > 0 && !filtering}
            {@const foldLabel = t(isCollapsed ? 'projects.expand' : 'projects.collapse', {
              name: project.name,
            })}
            <Button
              variant="quiet"
              size="sm"
              icon
              label={foldLabel}
              aria-expanded={!isCollapsed}
              onclick={() => collapsed.toggle(project.path)}
            >
              <svg
                class="arrow"
                class:open={!isCollapsed}
                aria-hidden="true"
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
              >
                <path
                  d="M3.5 1.5 7 5 3.5 8.5"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </Button>
          {:else}
            <!-- Without sessions, or while a filter shows what it finds, there is nothing to
                 collapse; the name stays in line. -->
            <span class="fold" aria-hidden="true"></span>
          {/if}
          <button
            class="project"
            type="button"
            title={project.path}
            aria-current={showsOverview(project)}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            class:moving={drag?.moving && drag.path === project.path}
            onpointerdown={(event) => startDrag(event, project, index)}
            onpointermove={followDrag}
            onpointerup={endDrag}
            onpointercancel={() => (drag = null)}
            onkeydown={(event) => {
              cancelDrag(event);
              moveByKey(event, project, index);
            }}
            onclick={() => {
              if (dragJustEnded) {
                dragJustEnded = false;
                return;
              }
              showOverview(project);
            }}
          >
            <span class="name">{project.name}</span>
            {#if project.branch != null}
              <span class="branch">{project.branch}</span>
            {/if}
            {#if project.folderMissing}
              <Badge>{t('projects.folder_missing')}</Badge>
            {/if}
            {#if isCollapsed}
              <!-- The sessions that are hidden still show their state. -->
              <span class="dots">
                {#each ofProject as session (session.id)}
                  <span
                    class="dot {signalOf(session)}"
                    class:muted={session.muted}
                    title={session.title ?? t('sessions.untitled')}
                  ></span>
                {/each}
              </span>
            {/if}
          </button>
          {#if !project.folderMissing}
            {@const addLabel = t('projects.new_session', { name: project.name })}
            <Button
              class="add"
              variant="quiet"
              size="sm"
              icon
              label={addLabel}
              onclick={() => onNewSession(project)}
            >
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path
                  d="M6 1.5v9M1.5 6h9"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </Button>
          {/if}
          <PopupMenu
            label={t('projects.menu', { name: project.name })}
            items={menuItems(project)}
          />
        </div>

        {#if ofProject.length > 0 && !isCollapsed}
          <ul>
            {#each ofProject as session (session.id)}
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
                    <TextField
                      class="new-name"
                      size="sm"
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
                  <ListRow
                    size="md"
                    class={['session', signalOf(session), { muted: session.muted }]}
                    aria-current={session.id === sessions.selectedId}
                    onclick={() => {
                      projects.select(project.path);
                      void sessions.select(session.id);
                      onSessionPicked();
                    }}
                    ondblclick={() => startRename(session)}
                  >
                    <span class="dot" aria-hidden="true"></span>
                    <span class="named">
                      {#if session.pinned}
                        <SessionMark kind="pinned" label={t('sessions.pin.mark')} />
                      {/if}
                      <span class="title">{session.title ?? t('sessions.untitled')}</span>
                    </span>
                    <span class="state">
                      {#if conflictText(conflicts, session, t) !== null}
                        <SessionMark
                          kind="conflict"
                          label={t('sessions.conflict_mark')}
                          title={conflictText(conflicts, session, t) ?? ''}
                        />
                      {/if}
                      {#if session.muted}
                        <SessionMark kind="muted" label={t('sessions.mute.mark')} />
                      {/if}
                      {t(signalText(signalOf(session)))}
                    </span>
                  </ListRow>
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
    {:else}
      <p class="none" role="status">{t('sidebar.filter.none')}</p>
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

  .none {
    margin: 0;
    padding: var(--space-10) var(--space-12);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    margin: var(--space-8);
    padding: var(--space-16);
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .card :global(.add-project) {
    align-self: flex-start;
  }

  .list {
    position: relative;
  }

  /* The selection: one lit bar that glides from row to row. It moves by `transform`, which
     the compositor animates on its own: choosing a session renders its conversation at the
     same time, and a move by `top` would wait for that and stutter. */
  .marker {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    will-change: transform;
    border-radius: var(--radius-md);
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent),
      color-mix(in srgb, var(--color-brand-primary-end) var(--tint-soft), transparent)
    );
    box-shadow:
      inset var(--ring)
        color-mix(in srgb, var(--color-brand-primary) var(--tint-strong), transparent),
      var(--glow-lg) color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
    transition:
      transform var(--motion-medium) var(--ease),
      height var(--motion-medium) var(--ease);
    pointer-events: none;
  }

  section {
    margin-bottom: var(--space-16);
  }

  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    height: 28px;
    padding: 0 0 0 var(--space-2);
    border-radius: var(--radius-md);
  }

  /* Where the arrow that collapses a project would stand: the name stays in line. */
  .fold {
    flex: none;
    width: 24px;
  }

  /* The arrow points down while the sessions show. */
  .arrow {
    transition: transform var(--motion-fast) var(--ease);
  }

  .arrow.open {
    transform: rotate(90deg);
  }

  /* A new session in this project. Quiet until the row is pointed at. */
  .row :global(.add) {
    opacity: 0;
  }

  .row:hover :global(.add),
  .row :global(.add:focus-visible) {
    opacity: 1;
  }

  .project {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
    height: 100%;
    padding: 0;
    text-align: left;
    border-radius: var(--radius-md);
  }

  .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-normal);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .project:hover .name,
  .row[data-marked] .name {
    color: var(--color-text-strong);
  }

  .branch {
    flex: 0 2 auto;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The sessions of a collapsed project: one dot each, in the colour of its state. */
  .dots {
    flex: none;
    display: flex;
    gap: var(--space-6);
    align-items: center;
    margin-left: var(--space-2);
  }

  .dots .dot {
    --state: var(--color-signal-ended);
  }

  .dots .working {
    --state: var(--color-signal-working);
  }

  .dots .yourTurn {
    --state: var(--color-signal-your-turn);
  }

  .dots .needsYou {
    --state: var(--color-signal-needs-you);
  }

  .dots .inTerminal,
  .dots .background {
    --state: var(--color-signal-background);
  }

  .dots .resting,
  .dots .muted {
    box-shadow: none;
  }

  .dots .muted {
    --state: var(--color-text-muted);

    opacity: var(--opacity-muted);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    margin-top: var(--space-2);
  }

  /* A session is a row of a list; while it is renamed, a form stands in its place. */
  .session,
  .list :global(.session) {
    --state: var(--color-signal-ended);

    position: relative;
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-10);
    width: 100%;
    height: 32px;
    /* The state stands at the right edge; the session's menu takes its place on hover. */
    padding: 0 var(--space-10) 0 var(--space-24);
    text-align: left;
    color: var(--color-text-normal);
  }

  .list :global(.session.resting) {
    color: var(--color-text-muted);
  }

  .session.working,
  .list :global(.session.working) {
    --state: var(--color-signal-working);
  }

  .session.yourTurn,
  .list :global(.session.yourTurn) {
    --state: var(--color-signal-your-turn);
  }

  .session.needsYou,
  .list :global(.session.needsYou) {
    --state: var(--color-signal-needs-you);
  }

  .session.inTerminal,
  .session.background,
  .list :global(.session.inTerminal),
  .list :global(.session.background) {
    --state: var(--color-signal-background);
  }

  /* The marker shows which session is picked: the row adds no shimmer of its own to it. */
  .list :global(.session[aria-current='true']) {
    background-image: none;
  }

  /* A light runs through the row of a session that works and is not on screen. A layer three
     rows wide moves as a whole: a moving background would be painted anew for every picture. */
  .list :global(.session.working:not([aria-current='true'], :hover)) {
    isolation: isolate;
    overflow: hidden;
  }

  .list :global(.session.working:not(.muted, [aria-current='true'], :hover)::before) {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: -1;
    width: 300%;
    content: '';
    background: linear-gradient(
      90deg,
      transparent 0%,
      color-mix(in srgb, var(--color-signal-working) var(--tint-soft), transparent) 50%,
      transparent 100%
    );
    background-size: calc(100% / 1.5) 100%;
    animation: flow var(--motion-breath) linear infinite;
    pointer-events: none;
  }

  @keyframes flow {
    to {
      transform: translateX(calc(-100% / 1.5));
    }
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: var(--radius-full);
    background: var(--state);
    box-shadow: var(--glow-sm) var(--state);
    transition:
      background var(--motion-slow) var(--ease),
      box-shadow var(--motion-slow) var(--ease);
  }

  .named {
    display: flex;
    align-items: center;
    gap: var(--space-6);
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
    gap: var(--space-6);
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--state);
    transition:
      color var(--motion-slow) var(--ease),
      opacity var(--motion-fast) var(--ease);
  }

  /* Pointer, focus or an open menu on the row: the three dots stand where the state was. */
  li:hover .state,
  li:has(.session-menu:focus-within) .state,
  li:has(:global(.more.open)) .state {
    opacity: 0;
  }

  /* A muted session does not ask for attention: no colour of its state, no glow, no light. */
  .session.muted,
  .list :global(.session.muted) {
    --state: var(--color-text-muted);
  }

  :global(.session.muted) .dot {
    box-shadow: none;
    opacity: var(--opacity-muted);
  }

  /* Closing a session: the button lies over the state and shows when the row is pointed at
     or reached by keyboard. */
  /* The session's menu sits on the row's right edge; it is quiet until the row is pointed at. */
  .session-menu {
    position: absolute;
    top: 5px;
    /* In one line with the project's menu above: its dots stand 13px from the right edge. */
    right: 3px;
  }

  form.session {
    grid-template-columns: 10px minmax(0, 1fr);
  }

  form.session :global(.new-name) {
    min-width: 0;
  }

  /* The three dots of a project and of a session show only under the pointer, with the
     keyboard on them, or while their menu is open: many rows of dots would be noise. */
  .row :global(.more),
  li :global(.more) {
    opacity: 0;
  }

  .row:hover :global(.more),
  li:hover :global(.more),
  .row :global(.more:focus-visible),
  li :global(.more:focus-visible),
  .row :global(.more.open),
  li :global(.more.open) {
    opacity: 1;
  }

  /* A project that is dragged stays in its place, faded; a line shows where it would land. */
  section.dragged {
    opacity: var(--opacity-disabled);
  }

  .project.moving {
    cursor: grabbing;
  }

  .drop-line {
    position: absolute;
    right: 4px;
    left: 4px;
    z-index: 2;
    height: 2px;
    pointer-events: none;
    background: var(--color-brand-primary);
    border-radius: var(--radius-xs);
    box-shadow: var(--glow-sm) var(--color-brand-primary);
  }

  /* The button of a session's menu stays inside the frame of the session it belongs to. */
  .session-menu :global(.more) {
    width: 20px;
    height: 22px;
    border-radius: var(--radius-sm);
  }
</style>
