import "server-only";

import { isPaused } from "@/domain/pause";
import { addDays, localDate, localMinutes } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runVerdicts, type VerdictRunResult } from "./aiVerdicts";
import { checkDay, checkMessage, type DayCheck } from "./dayCheck";
import { closeAbandoned, ensureDay, GameError } from "./game";
import { repo } from "./http";
import { sendToAdmins } from "./push";

export interface DailyRunResult {
  today: string;
  closedMatches: number;
  verdicts: VerdictRunResult | "skipped" | "failed";
  aggregatedDays: string[];
  todayPrepared: boolean | string;
  tomorrowPrepared: boolean | string;
  /** What the check of today's and tomorrow's match found; null if all was in order. */
  check: string | null;
}

/** app_config key: the last warning sent, so the same one does not come every ten minutes. */
const WARNED_KEY = "day_check";

/**
 * From this local time on, tomorrow's set is prepared a day early, so it is
 * ready (and visible in admin) before the match unlocks at midnight. A manual
 * set for tomorrow must be published before this time: a prepared day is locked.
 */
export const PREPARE_AHEAD_FROM = 11 * 60 + 30;

/**
 * The daily job, run every ~10 minutes (docs/ARCHITECTURE.md § 6). Every step
 * is safe to repeat, and a failing step does not stop the ones after it.
 *   1. close matches of earlier days that were never finished
 *   2. check that the matches of today and tomorrow can be played (dayCheck.ts);
 *      before the verdicts, so VAR judges with the full answer lists
 *   3. about once an hour, AI verdicts and corrections (needs ANTHROPIC_API_KEY);
 *      always before step 4 closes a day, because a closed day is not corrected
 *   4. aggregate finished days: statistics, and the day becomes final
 *   5. prepare today, and from 11:30 also tomorrow (days of a pause are left out)
 *   6. tell the admins what the check found, once per finding
 */
export async function runDaily(now = Date.now()): Promise<DailyRunResult> {
  const r = repo();
  const db = supabaseAdmin();
  const config = await r.getConfig();
  const today = localDate(new Date(now), config.timezone);
  const result: DailyRunResult = { today, closedMatches: 0, verdicts: "skipped", aggregatedDays: [], todayPrepared: false, tomorrowPrepared: false, check: null };

  try {
    result.closedMatches = await closeAbandoned(r, await r.listOpenMatches(today), now, today);
  } catch (e) {
    report("close abandoned", e);
  }

  const checks: DayCheck[] = [];
  for (const date of [today, addDays(today, 1)]) {
    if (isPaused(config.pause, date)) continue;
    try {
      const c = await checkDay(r, date, config);
      if (c) checks.push(c);
    } catch (e) {
      report(`check ${date}`, e);
      checks.push({ date, repaired: [], problems: ["provjera nije uspjela"] });
    }
  }

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      result.verdicts = (await runVerdicts()) ?? "skipped";
    } catch (e) {
      report("verdicts", e);
      result.verdicts = "failed";
    }
  }

  try {
    const { data, error } = await db.rpc("days_to_aggregate", { p_before: today });
    if (error) throw new Error(error.message);
    for (const d of data as Array<{ date: string; locale: string }>) {
      const done = await db.rpc("aggregate_day", { p_date: d.date, p_locale: d.locale });
      if (done.error) throw new Error(done.error.message);
      if (done.data === true) result.aggregatedDays.push(d.date);
    }
  } catch (e) {
    report("aggregate", e);
  }

  const prepare = async (date: string, step: string): Promise<boolean | string> => {
    if (isPaused(config.pause, date)) return "paused";
    try {
      await ensureDay(r, date);
      return true;
    } catch (e) {
      report(step, e);
      return e instanceof GameError ? e.code : "failed";
    }
  };
  result.todayPrepared = await prepare(today, "prepare today");
  if (localMinutes(new Date(now), config.timezone) >= PREPARE_AHEAD_FROM) result.tomorrowPrepared = await prepare(addDays(today, 1), "prepare tomorrow");

  if (typeof result.todayPrepared === "string" && result.todayPrepared !== "paused") checks.push({ date: today, repaired: [], problems: ["utakmica nije izvučena"] });
  result.check = checkMessage(checks);
  if (result.check) {
    try {
      await warn(result.check);
    } catch (e) {
      report("warning", e);
    }
  }

  return result;
}

/** Logs the finding and sends it to the admins' phones, unless it is the one sent last. */
async function warn(message: string) {
  console.error("day check:", message);
  const db = supabaseAdmin();
  const { data, error } = await db.from("app_config").select("value").eq("key", WARNED_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  if ((data?.value as { message?: string } | undefined)?.message === message) return;
  if ((await sendToAdmins(message)) === 0) console.error("day check: no admin phone got the warning");
  const saved = await db.from("app_config").upsert({ key: WARNED_KEY, value: { message }, updated_at: new Date().toISOString() });
  if (saved.error) throw new Error(saved.error.message);
}

function report(step: string, e: unknown) {
  console.error(`daily job: ${step} failed`, e instanceof Error ? e.message : e);
}
