/**
 * Daily spending limit of the VAR job (docs/ARCHITECTURE.md § 11). A request
 * starts only if its highest possible cost still fits, so the limit is never
 * passed. A new day starts from zero.
 */

export const DAILY_LIMIT_USD = 0.2;
/** The second model may use at most this part, so the first one always has money left. */
export const SECOND_LIMIT_USD = 0.1;
/** The daily job runs every 10 minutes, verdicts about once an hour. */
const EVERY_MS = 55 * 60_000;

export interface AiSpend {
  date: string;
  /** Spent that day, both models together. */
  usd: number;
  /** Spent that day by the second model. */
  secondUsd: number;
  lastRun: number;
}

export function spendFor(stored: unknown, today: string): AiSpend {
  const s = stored as Partial<AiSpend> | null | undefined;
  if (!s || s.date !== today) return { date: today, usd: 0, secondUsd: 0, lastRun: 0 };
  // A damaged record of today counts as used up, never as empty.
  const amount = (v: unknown, limit: number) => (typeof v === "number" && v >= 0 ? v : limit);
  return {
    date: today,
    usd: amount(s.usd, DAILY_LIMIT_USD),
    secondUsd: amount(s.secondUsd, SECOND_LIMIT_USD),
    lastRun: typeof s.lastRun === "number" ? s.lastRun : 0,
  };
}

/** Also true on the first run of a new day: yesterday's answers must be judged before that day closes. */
export function verdictsDue(s: AiSpend, now: number): boolean {
  return now - s.lastRun >= EVERY_MS;
}

export function canSpend(s: AiSpend, worst: number, second: boolean): boolean {
  return s.usd + worst <= DAILY_LIMIT_USD && (!second || s.secondUsd + worst <= SECOND_LIMIT_USD);
}

export function addSpend(s: AiSpend, usd: number, second: boolean): AiSpend {
  return { ...s, usd: s.usd + usd, secondUsd: s.secondUsd + (second ? usd : 0) };
}
