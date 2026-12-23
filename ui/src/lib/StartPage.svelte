<script lang="ts">
  // The page behind a window in which no session is chosen: a departure board with the
  // sessions of all projects, the one active last first, and below it what Tower has to
  // report right after its start. A click on a flight opens its session: the status flaps
  // over to "boarding", and the sheets of the start sweep the page away.
  import { tick } from 'svelte';
  import type { Locale } from './bridge';
  import Button from './Button.svelte';
  import DeparturePage from './DeparturePage.svelte';
  import { clockText, type Flight, STATUS_LENGTH, whenLength } from './departures';
  import FlapCell from './FlapCell.svelte';
  import FlapWord from './FlapWord.svelte';
  import FlightBoard from './FlightBoard.svelte';
  import FunFact from './FunFact.svelte';
  import type { Translate } from './i18n';
  import ListRow from './ListRow.svelte';
  import type { NewsAction, StartNews } from './startNews';

  let {
    flights,
    news,
    now,
    locale,
    t,
    onOpen,
    onMergeRequests,
    onUpdate,
    onClaudeUpdate,
  }: {
    flights: Flight[];
    news: StartNews[];
    now: Date;
    locale: Locale;
    t: Translate;
    /** The user wants to go on in this session. */
    onOpen: (id: string) => void;
    onMergeRequests: (path: string) => void;
    onUpdate: () => void;
    /** The user wants Claude Code to update itself. */
    onClaudeUpdate: () => void;
  } = $props();

  /** How long a button says that its command was copied. */
  const COPIED_MS = 1500;

  /** The row whose command was just copied. */
  let copied = $state<string | null>(null);
  /** The flight the user boards. */
  let boarding = $state<string | null>(null);

  const timeLength = $derived(whenLength(locale));

  async function open(id: string) {
    if (boarding !== null) return;
    boarding = id;
    // Once the page leaves, nothing on it is drawn anew: the status has to turn before.
    await tick();
    onOpen(id);
  }

  function statusOf(flight: Flight): string {
    return boarding === flight.id ? t('console.fresh.boarding') : flight.status;
  }

  async function act(id: string, action: NewsAction) {
    if (action.kind === 'mergeRequests') onMergeRequests(action.path);
    else if (action.kind === 'update') onUpdate();
    else if (action.kind === 'claudeUpdate') onClaudeUpdate();
    else {
      await navigator.clipboard.writeText(action.command);
      copied = id;
      setTimeout(() => {
        if (copied === id) copied = null;
      }, COPIED_MS);
    }
  }

  function label(id: string, action: NewsAction): string {
    if (action.kind === 'mergeRequests') return t('start_page.show');
    if (action.kind === 'update') return t('footer.update_news');
    if (action.kind === 'claudeUpdate') {
      return action.retry ? t('start_page.claude.retry') : t('start_page.claude.update');
    }
    return copied === id ? t('console.code.copied') : t('console.code.copy');
  }
</script>

<DeparturePage class="start-page" boarding={boarding !== null}>
  <header>
    <h2>{t('console.empty.title')}</h2>
    <span class="clock"><FlapWord word={clockText(now, locale)} length={5} /></span>
  </header>

  {#if flights.length > 0}
    <FlightBoard label={t('start_page.last')}>
      {#snippet captions()}
        <FlapCell caption class="when" text={t('start_page.last')} length={timeLength} />
        <span class="to">{t('console.fresh.destination')}</span>
        <span class="project">{t('start_page.project')}</span>
        <FlapCell caption text={t('console.fresh.status')} length={STATUS_LENGTH} />
      {/snippet}
      {#each flights as flight (flight.id)}
        <li>
          <ListRow
            class="flight"
            size="two"
            title={flight.title}
            onclick={() => void open(flight.id)}
          >
            <FlapCell class="when" text={flight.when} length={timeLength} />
            <span class="to">
              <b>{flight.title}</b>
              <span class="line">
                <span class="near">{flight.project}</span>
                {flight.line}
              </span>
            </span>
            <span class="project">
              {flight.project}
              {#if flight.branch}<span class="branch">{flight.branch}</span>{/if}
            </span>
            <FlapCell
              text={statusOf(flight)}
              length={STATUS_LENGTH}
              tone={boarding === flight.id ? 'boarding' : flight.tone}
            />
          </ListRow>
        </li>
      {/each}
    </FlightBoard>
  {:else}
    <p class="none">{t('start_page.no_sessions')}</p>
  {/if}

  {#if news.length > 0}
    <section>
      <h3>{t('start_page.news')}</h3>
      <ul class="news">
        {#each news as { id, tone, title, detail, code, busy, action } (id)}
          <li aria-busy={busy}>
            <i class="lamp {tone}" class:busy></i>
            <div class="text">
              <b {title}>{title}</b>
              <span class:code title={detail}>{detail}</span>
            </div>
            {#if action}
              <Button
                tone={copied === id ? 'success' : undefined}
                disabled={busy}
                onclick={() => void act(id, action)}
              >
                {label(id, action)}
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <div class="fact"><FunFact {t} /></div>
</DeparturePage>

<style>
  header {
    display: flex;
    gap: var(--space-16);
    align-items: center;
    justify-content: space-between;
  }

  /* Set like the wordmark. */
  h2 {
    padding-right: var(--space-4);
    margin: 0;
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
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

  .clock {
    color: var(--color-brand-highlight);
  }

  ul {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .project,
  .branch {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .project {
    flex: none;
    width: 150px;
  }

  .branch {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-faint);
  }

  /* Without room for a column of its own the project stands before the line. */
  .near {
    display: none;
    color: var(--color-text-muted);
  }

  @container (max-width: 900px) {
    .project {
      display: none;
    }

    .near {
      display: inline;
    }
  }

  .none {
    margin: 0;
    color: var(--color-text-muted);
  }

  h3 {
    margin: 0 0 var(--space-8);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-muted);
  }

  .news {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
    gap: var(--space-8);
  }

  .news li {
    display: flex;
    gap: var(--space-10);
    align-items: center;
    min-width: 0;
    padding: var(--space-8) var(--space-8) var(--space-8) var(--space-12);
    background: color-mix(in srgb, var(--color-surface-panel) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line);
    border-radius: var(--radius-lg);
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .text b,
  .text span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .text b {
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
  }

  .text span {
    font-size: var(--font-size-sm);
    color: var(--color-text-faint);
  }

  .text .code {
    font-family: var(--font-code);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    user-select: text;
  }

  .lamp {
    flex: none;
    width: 8px;
    height: 8px;
    background: currentcolor;
    border-radius: var(--radius-full);
    box-shadow: var(--glow-sm) currentcolor;
  }

  .action {
    color: var(--color-signal-your-turn);
  }

  .tight {
    color: var(--color-signal-needs-you);
  }

  .info {
    color: var(--color-feedback-info);
  }

  .done {
    color: var(--color-signal-done);
  }

  /* It pulses while what the row reports is under way. */
  .lamp.busy {
    animation: blink var(--motion-pulse) ease-in-out infinite;
  }

  .fact {
    display: grid;
    flex: 1;
    place-items: end center;
  }

  @keyframes blink {
    50% {
      opacity: var(--opacity-disabled);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lamp.busy {
      animation: none;
    }
  }
</style>
