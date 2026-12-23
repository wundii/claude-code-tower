// The words of the departure boards. On the start page stand the sessions of all projects as
// flights, the one active last first; the overview of a project words its board with the same
// parts. The core says when each was active and what was written last.
import type { Locale, Project, RecentSession, Session } from './bridge';
import type { Translate } from './i18n';
import { modelName } from './modelName';
import { CONTEXT_HIGH_PERCENT, contextPercent } from './sessionFigures';
import { signalOf, type SessionSignal } from './sessionSignal';

/** How many flights the board has. Every session stands in the side bar anyway. */
const FLIGHTS = 6;
/** The most letters a status has (see `start_page.status` in the catalogs). */
export const STATUS_LENGTH = 12;

/** What the status of a flight means, and with that its colour. */
export type FlightTone = SessionSignal | 'tight';

export interface Flight {
  id: string;
  title: string;
  /** What Claude suggests next, or else what the user wrote last. */
  line: string;
  project: string;
  branch: string | null;
  /** The time for today, the word for yesterday, else the day. Empty if it is not known. */
  when: string;
  status: string;
  tone: FlightTone;
}

export function departures(facts: {
  recent: RecentSession[];
  sessions: Session[];
  projects: Pick<Project, 'path' | 'name' | 'branch'>[];
  now: Date;
  locale: Locale;
  t: Translate;
}): Flight[] {
  const { recent, sessions, projects, now, locale, t } = facts;

  return recent
    .flatMap((left) => {
      const session = sessions.find(({ id }) => id === left.sessionId);
      if (!session) return [];
      const project = projects.find(({ path }) => path === session.projectPath);
      return [
        {
          id: session.id,
          title: session.title ?? t('sessions.untitled'),
          line: lineOf(session, left, t),
          project: project?.name ?? '',
          branch: project?.branch ?? null,
          when:
            left.lastActiveSeconds == null
              ? ''
              : whenText(new Date(left.lastActiveSeconds * 1000), now, locale),
          ...statusOf(session, t),
        },
      ];
    })
    .slice(0, FLIGHTS);
}

function lineOf(session: Session, left: RecentSession, t: Translate): string {
  if (session.suggestion) return t('projects.overview.suggestion', { text: session.suggestion });
  if (left.lastPrompt) return t('start_page.you', { text: left.lastPrompt });
  return session.details.model ? modelName(session.details.model) : '';
}

/** What the status says of a session, on every board. */
export function stateOf(session: Session, t: Translate): Pick<Flight, 'status' | 'tone'> {
  const tone = signalOf(session);
  switch (tone) {
    case 'needsYou':
      return { status: t('start_page.status.needs_you'), tone };
    case 'working':
      return { status: t('start_page.status.working'), tone };
    case 'background':
      return { status: t('start_page.status.background'), tone };
    case 'inTerminal':
      return { status: t('start_page.status.in_terminal'), tone };
  }

  // The user is next, or the session rests: then it counts what it holds ready.
  if (session.suggestion) return { status: t('start_page.status.suggestion'), tone: 'yourTurn' };
  return tone === 'yourTurn'
    ? { status: t('start_page.status.your_turn'), tone }
    : { status: t('start_page.status.resting'), tone };
}

/** The start page has no column for the context: a nearly full one takes the status. */
function statusOf(session: Session, t: Translate): Pick<Flight, 'status' | 'tone'> {
  const state = stateOf(session, t);
  const percent = contextPercent(session.details);
  const idle = state.tone === 'yourTurn' || state.tone === 'resting';
  return idle && percent !== null && percent >= CONTEXT_HIGH_PERCENT
    ? { status: t('start_page.status.context', { percent: `${percent}` }), tone: 'tight' }
    : state;
}

function yesterday(locale: Locale): string {
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-1, 'day');
}

/** How many flaps the column with the time needs in this language. */
export function whenLength(locale: Locale): number {
  return yesterday(locale).length;
}

export function clockText(now: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** The time for today, the word for yesterday, else the day. */
export function whenText(then: Date, now: Date, locale: Locale): string {
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Rounded: a day on which the clocks change has 23 or 25 hours.
  const days = Math.round((day(now).getTime() - day(then).getTime()) / 86_400_000);
  if (days <= 0) return clockText(then, locale);
  if (days === 1) return yesterday(locale).toLocaleUpperCase(locale);
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' }).format(then);
}
