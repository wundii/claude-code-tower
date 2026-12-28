// How things stand with Claude, in the terms of the game (spec 0050, FB8 to FB11).
import type { AccountUsage, Session } from './bridge';
import type { ClaudeInGame } from './fundboot/fundboot';

const WINDOW_MINUTES = 300;
const LANTERNS = 6;
const TOKENS_PER_LANTERN = 1500;

type Shown = Pick<Session, 'state' | 'turnTokens'>;
type Other = Pick<Session, 'state' | 'muted'>;

/**
 * @param session the session the game was opened from
 * @param all every open session: a question of any of them rings the bell
 * @param usage what is known about the limits of the account of the session
 */
export function claudeInGame(
  session: Shown | null,
  all: Other[],
  usage: AccountUsage | undefined,
  nowSeconds: number,
): ClaudeInGame {
  const working = session?.state === 'working';

  return {
    app: appOf(session, all),
    ...limitOf(usage, working, nowSeconds),
    prog: working
      ? Math.min(LANTERNS, Math.floor((session?.turnTokens ?? 0) / TOKENS_PER_LANTERN))
      : LANTERNS,
  };
}

function appOf(session: Shown | null, all: Other[]): ClaudeInGame['app'] {
  const asks =
    session?.state === 'needsYou' ||
    all.some((other) => other.state === 'needsYou' && !other.muted);
  if (asks) return 'ask';

  return session?.state === 'working' ? 'work' : 'done';
}

function limitOf(
  usage: AccountUsage | undefined,
  working: boolean,
  nowSeconds: number,
): Pick<ClaudeInGame, 'clock' | 'used'> {
  const limit = usage?.fiveHour ?? null;
  const left = limit === null ? 0 : (limit.resetsAtSeconds - nowSeconds) / 60;
  if (limit !== null && left > 0) {
    const over = WINDOW_MINUTES - left;
    return { clock: Math.min(WINDOW_MINUTES, Math.max(0, over)), used: limit.usedPercent };
  }

  // The five hours are over. If Claude works, new ones have begun that are not known yet. With
  // nothing known at all it stays night, or an account without limits would never see one.
  const over = limit !== null || (usage?.sevenDay ?? null) !== null;
  return { clock: over && !working ? WINDOW_MINUTES : 0, used: 0 };
}
