import "server-only";

import { localDate } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runVerdicts, type VerdictRunResult } from "./aiVerdicts";
import { closeAbandoned, ensureDay, GameError } from "./game";
import { repo } from "./http";

export interface DailyRunResult {
  today: string;
  closedMatches: number;
  verdicts: VerdictRunResult | "skipped" | "failed";
  aggregatedDays: string[];
  todayPrepared: boolean | string;
}

/**
 * The daily job, run every ~10 minutes (docs/ARCHITECTURE.md § 6). Every step
 * is safe to repeat, and a failing step does not stop the ones after it.
 *   1. close abandoned matches
 *   2. AI verdicts and corrections (needs ANTHROPIC_API_KEY)
 *   3. aggregate finished days: statistics, and the day becomes final
 *   4. prepare today
 */
export async function runDaily(now = Date.now()): Promise<DailyRunResult> {
  const r = repo();
  const db = supabaseAdmin();
  const config = await r.getConfig();
  const today = localDate(new Date(now), config.timezone);
  const result: DailyRunResult = { today, closedMatches: 0, verdicts: "skipped", aggregatedDays: [], todayPrepared: false };

  try {
    result.closedMatches = await closeAbandoned(r, await r.listOpenMatches(), now, today);
  } catch (e) {
    report("close abandoned", e);
  }

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      result.verdicts = await runVerdicts();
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

  try {
    await ensureDay(r, today);
    result.todayPrepared = true;
  } catch (e) {
    result.todayPrepared = e instanceof GameError ? e.code : "failed";
    report("prepare today", e);
  }

  return result;
}

function report(step: string, e: unknown) {
  console.error(`daily job: ${step} failed`, e instanceof Error ? e.message : e);
}
