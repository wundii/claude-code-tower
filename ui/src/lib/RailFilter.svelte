<script lang="ts">
  // The filter of the narrow rail (spec 0017, S5): a button that opens a panel beside the
  // rail, with the field and the names of what it finds, which the rail itself has no room for.
  import type { Session } from './bridge';
  import type { Translate } from './i18n';
  import { MOTION_FAST, pop } from './motion';
  import { isFiltering, type FilteredProject } from './projectFilter';
  import { signalOf } from './sessionSignal';
  import SidebarFilterField from './SidebarFilterField.svelte';

  let {
    query = $bindable(''),
    found,
    t,
    onProject,
    onSession,
  }: {
    query?: string;
    found: FilteredProject[];
    t: Translate;
    onProject: (path: string) => void;
    onSession: (session: Session) => void;
  } = $props();

  let open = $state(false);
  let button = $state<HTMLButtonElement>();

  function close() {
    open = false;
    button?.focus();
  }

  /** What was looked for is found: the rail shows everything again. */
  function take(show: () => void) {
    open = false;
    query = '';
    show();
  }

  function takeFirst() {
    const first = found[0];
    if (!isFiltering(query) || !first) return;

    const session = first.sessions[0];
    take(() => (session ? onSession(session) : onProject(first.project.path)));
  }
</script>

<div class="anchor">
  <button
    type="button"
    class="open"
    class:filtering={isFiltering(query)}
    aria-label={t('sidebar.filter.label')}
    title={t('sidebar.filter.label')}
    aria-haspopup="dialog"
    aria-expanded={open}
    bind:this={button}
    onclick={() => (open = !open)}
  >
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 14 14" fill="none">
      <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
      <path d="m9.2 9.2 3.3 3.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
    </svg>
  </button>

  {#if open}
    <div class="backdrop" role="presentation" onclick={close}></div>
    <div
      class="panel"
      role="dialog"
      aria-label={t('sidebar.filter.label')}
      transition:pop={{ duration: MOTION_FAST }}
    >
      <ul>
        {#each found as { project, sessions } (project.path)}
          <li>
            <button
              type="button"
              class="project"
              onclick={() => take(() => onProject(project.path))}
            >
              {project.name}
            </button>
          </li>
          {#each sessions as session (session.id)}
            <li>
              <button type="button" class="session" onclick={() => take(() => onSession(session))}>
                <span class="dot {signalOf(session)}" aria-hidden="true"></span>
                <span class="title">{session.title ?? t('sessions.untitled')}</span>
              </button>
            </li>
          {/each}
        {:else}
          <li class="none">{t('sidebar.filter.none')}</li>
        {/each}
      </ul>
      <SidebarFilterField bind:query focused {t} onEnter={takeFirst} onLeave={close} />
    </div>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
    flex: none;
  }

  button {
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .open {
    display: grid;
    place-items: center;
    width: 36px;
    height: 32px;
    padding: 0;
    color: var(--color-text-muted);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
  }

  .open:hover,
  .open[aria-expanded='true'] {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  /* The rail shows only a part as long as the text stands. */
  .open.filtering {
    color: var(--color-text-strong);
    background: color-mix(in srgb, var(--color-brand-secondary) var(--tint-selected), transparent);
    border-color: var(--color-brand-secondary);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--layer-panel);
  }

  .panel {
    position: absolute;
    bottom: 0;
    left: calc(100% + 10px);
    z-index: calc(var(--layer-panel) + 1);
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    width: 300px;
    max-height: min(460px, 70vh);
    padding: var(--space-8);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    transform-origin: bottom left;
    box-shadow:
      var(--ring) color-mix(in srgb, var(--color-brand-primary) var(--tint-selected), transparent),
      var(--shadow-menu);
  }

  ul {
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .project,
  .session {
    display: flex;
    gap: var(--space-8);
    align-items: center;
    width: 100%;
    min-height: 28px;
    padding: 0 var(--space-8);
    font-size: var(--font-size-md);
    text-align: left;
    border-radius: var(--radius-md);
  }

  .project {
    font-weight: var(--font-weight-bold);
    color: var(--color-text-strong);
  }

  .session {
    padding-left: var(--space-16);
    color: var(--color-text-normal);
  }

  .project:hover,
  .session:hover {
    color: var(--color-text-strong);
    background: var(--color-surface-hover);
  }

  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    --state: var(--color-signal-ended);

    flex: none;
    width: 8px;
    height: 8px;
    background: var(--state);
    border-radius: var(--radius-full);
  }

  .dot.working {
    --state: var(--color-signal-working);
  }

  .dot.yourTurn {
    --state: var(--color-signal-your-turn);
  }

  .dot.needsYou {
    --state: var(--color-signal-needs-you);
  }

  .dot.inTerminal,
  .dot.background {
    --state: var(--color-signal-background);
  }

  .none {
    padding: var(--space-10) var(--space-8);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }
</style>
