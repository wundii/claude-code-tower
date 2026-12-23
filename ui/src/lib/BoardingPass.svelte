<script lang="ts">
  // The boarding pass of a session nobody has written in yet: where it starts, and with which
  // model, mode and account. What is not known yet is left out. Its destination flaps through
  // funny places. With `flaps-next` around it the status turns to "departed" and the stub is
  // torn off. It is decoration: what it says stands in the window as well.
  import { onMount, untrack } from 'svelte';
  import type { SessionDetails } from './bridge';
  import FlapWord from './FlapWord.svelte';
  import type { Translate } from './i18n';
  import { modelName } from './modelName';
  import { modeName } from './permissionMode';

  let {
    t,
    project,
    branch = null,
    details,
    account,
    number = 1,
  }: {
    t: Translate;
    /** The name of the project. */
    project: string;
    branch?: string | null;
    details?: SessionDetails;
    /** The account the session runs on, once it is known. */
    account?: string;
    /** The number of the flight. */
    number?: number;
  } = $props();

  /** How many destinations the pass flaps through, and how long each one stays. */
  const GOALS = 4;
  const GOAL_FOR = 4000;
  /** The most letters a destination has. */
  const GOAL_LENGTH = 10;

  /** Some of the words in another order each time. */
  function pick(words: string[], count: number): string[] {
    const rest = [...words];
    const picked: string[] = [];
    while (picked.length < count && rest.length > 0) {
      picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
    }
    return picked;
  }

  // Picked once for this pass: it does not change its mind while it stands there.
  const goals = untrack(() => pick(t('console.fresh.goals').split('|'), GOALS));
  let goal = $state(0);

  onMount(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const turning = setInterval(() => (goal = (goal + 1) % goals.length), GOAL_FOR);
    return () => clearInterval(turning);
  });

  /** The most letters the start has in large type. A longer branch is set small, in lines. */
  const START_LENGTH = 18;
  const start = $derived(branch ?? project);
  /** The start in parts: a line breaks behind a slash, a dash or an underscore. */
  const startParts = $derived(start.split(/(?<=[/_-])/));

  const airline = $derived(t('console.fresh.number').split(' ')[0] ?? '');
  const boarding = $derived(t('console.fresh.boarding'));
  const departed = $derived(t('console.fresh.departed'));

  const facts = $derived(
    [
      { name: t('start_page.project'), value: project },
      {
        name: t('console.details.model_unknown'),
        value: details?.model ? modelName(details.model) : undefined,
      },
      {
        name: t('console.details.mode_unknown'),
        value: details?.permissionMode ? modeName(details.permissionMode, t) : undefined,
      },
      { name: t('accounts.pick'), value: account },
    ].filter((fact) => fact.value),
  );
</script>

<div class="pass" aria-hidden="true">
  <section class="ticket">
    <header>
      <span class="wordmark">{t('app.name')}</span>
      <small>{t('console.fresh.pass')}</small>
    </header>
    <div class="way">
      <div class="from">
        <small>{t('console.fresh.from')}</small>
        <span class="place" class:long={start.length > START_LENGTH}>
          {#each startParts as part, index (index)}{part}<wbr />{/each}
        </span>
      </div>
      <!-- With little room the line gets shorter, not the plane smaller. -->
      <svg
        viewBox="0 0 120 26"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <path d="M0 13h46M74 13h46" stroke-dasharray="3 4" />
        <path
          transform="matrix(-1 0 0 1 120 0)"
          d="M50 13l4-1 5-8h2.5l-1.5 8h6l2-2.5h1.5l-1 3.5 1 3.5h-1.5l-2-2.5h-6l1.5 8h-2.5l-5-8z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
      <div>
        <small>{t('console.fresh.to')}</small>
        <span class="goal"><FlapWord word={goals[goal] ?? ''} length={GOAL_LENGTH} brand /></span>
      </div>
    </div>
    <dl>
      {#each facts as { name, value } (name)}
        <div>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      {/each}
    </dl>
  </section>
  <section class="stub">
    <header>
      <small>{t('console.fresh.flight')}</small>
      <span class="number">{airline} {`${number}`.padStart(3, '0')}</span>
    </header>
    <small>{t('console.fresh.status')}</small>
    <span class="status">
      <FlapWord
        word={boarding}
        length={Math.max(boarding.length, departed.length)}
        next={departed}
      />
    </span>
    <div class="bars"></div>
  </section>
</div>

<style>
  .pass {
    display: flex;
    max-width: 100%;
    filter: drop-shadow(var(--shadow-menu) var(--color-surface-ink));
  }

  section {
    position: relative;
    box-sizing: border-box;
    padding: 0 var(--space-24) var(--space-20);
    background: var(--color-surface-raised);
  }

  /* One strip in Tower's colours runs over ticket and stub. */
  section::before {
    content: '';
    position: absolute;
    inset: 0 0 auto;
    height: 6px;
    background: linear-gradient(90deg, var(--color-brand-primary), var(--color-brand-primary-end));
  }

  .stub::before {
    background: linear-gradient(
      90deg,
      var(--color-brand-primary-end),
      var(--color-brand-highlight)
    );
  }

  /* Two notches where the stub is torn off. */
  .ticket {
    flex: 0 1 560px;
    min-width: 0;
    overflow: hidden;
    border-radius: var(--radius-lg) 0 0 var(--radius-lg);
    mask:
      radial-gradient(circle 9px at 100% 0, transparent 98%, black) 0 0 / 100% 51% no-repeat,
      radial-gradient(circle 9px at 100% 100%, transparent 98%, black) 0 100% / 100% 51% no-repeat;
  }

  .stub {
    flex: none;
    overflow: hidden;
    border-left: 2px dashed var(--color-surface-line-strong);
    border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
    transform-origin: 0 100%;
  }

  header {
    display: flex;
    gap: var(--space-16);
    align-items: center;
    justify-content: space-between;
    padding: var(--space-20) 0 var(--space-16);
  }

  small,
  dt {
    display: block;
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-strong);
    color: var(--color-text-faint);
  }

  .wordmark {
    padding-right: var(--space-4);
    font-size: var(--font-size-2xl);
    font-style: italic;
    font-weight: var(--font-weight-display);
    line-height: 1;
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

  .way {
    display: flex;
    gap: var(--space-16);
    align-items: start;
    margin-bottom: var(--space-20);
  }

  .from {
    flex: 0 1 auto;
    min-width: 0;
  }

  .place {
    display: block;
    font-family: var(--font-code);
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-strong);
    line-height: 26px;
    color: var(--color-text-strong);
    overflow-wrap: anywhere;
  }

  .place.long {
    font-size: var(--font-size-sm);
    line-height: 1.4;
  }

  /* On the line of the flaps, below the caption. */
  svg {
    flex: 1 0 40px;
    height: 26px;
    margin-top: calc(var(--font-size-xs) * 1.5);
    color: var(--color-text-faint);
  }

  dl {
    display: flex;
    gap: var(--space-24);
    margin: 0;
  }

  dl div {
    min-width: 0;
  }

  dd {
    overflow: hidden;
    margin: 0;
    font-weight: var(--font-weight-strong);
    color: var(--color-text-strong);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .number {
    font-family: var(--font-code);
    font-weight: var(--font-weight-strong);
    line-height: 22px;
    color: var(--color-text-strong);
  }

  .status {
    display: block;
    color: var(--color-signal-done);
  }

  /* The bars of a barcode. They say nothing. */
  .bars {
    height: 44px;
    margin-top: var(--space-12);
    background: repeating-linear-gradient(
      90deg,
      var(--color-text-normal) 0 2px,
      transparent 2px 5px,
      var(--color-text-normal) 5px 6px,
      transparent 6px 10px,
      var(--color-text-normal) 10px 13px,
      transparent 13px 15px
    );
  }

  /* The flight departs: the status turns, then the stub is torn off. */
  :global(.flaps-next) .stub {
    animation: tear var(--motion-slow) var(--ease) 200ms forwards;
  }

  @keyframes tear {
    25% {
      transform: rotate(7deg) translateX(6px);
    }

    to {
      opacity: 0;
      transform: rotate(28deg) translate(120px, 420px);
    }
  }

  /* In a narrow conversation the ticket stands alone. */
  @container (max-width: 720px) {
    .stub {
      display: none;
    }

    .ticket {
      border-radius: var(--radius-lg);
      mask: none;
    }
  }
</style>
