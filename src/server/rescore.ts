/* eslint-disable @typescript-eslint/no-explicit-any -- untyped Supabase rows, each is mapped to a typed shape right where it is read. */
import "server-only";

import type { GameConfig, Tier } from "@/domain/config";
import { replayAnswers } from "@/domain/match";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Corrects matches after verdicts (docs/GAME_DESIGN.md § 10): every answer
 * whose stored result differs from the verdict on its text gets the verdict's
 * result, and the whole match is replayed. Days already aggregated are final.
 * Safe to run any number of times: a corrected match no longer shows up.
 */
export async function rescoreMatches(
  db: SupabaseClient,
  config: GameConfig,
  fromDate: string,
): Promise<{ corrected: number; skipped: number }> {
  const changes = await rows(db.rpc("answers_to_rescore", { p_from: fromDate }));
  const byMatch = new Map<string, Map<number, { answerId: string | null; tier: Tier }>>();
  for (const c of changes) {
    if (!byMatch.has(c.match_id)) byMatch.set(c.match_id, new Map());
    byMatch.get(c.match_id)!.set(c.position, { answerId: c.answer_id, tier: c.tier as Tier });
  }

  let corrected = 0;
  let skipped = 0;
  for (const [matchId, fix] of byMatch) {
    const match = (await rows(db.from("matches").select("current_position").eq("id", matchId)))[0];
    const answers: Array<Record<string, any>> = await rows(
      db.from("match_answers").select("position, answer_id, tier, timed_out, by_verdict").eq("match_id", matchId).order("position"),
    );
    if (!match) continue;

    const next = answers.map((a) => {
      const f = fix.get(a.position);
      return f
        ? { position: a.position, answerId: f.answerId, tier: f.tier, timedOut: a.timed_out as boolean, byVerdict: f.answerId !== null }
        : { position: a.position, answerId: a.answer_id, tier: a.tier as Tier, timedOut: a.timed_out as boolean, byVerdict: a.by_verdict as boolean };
    });
    const state = replayAnswers(next, config);

    const ok = await rows(
      db.rpc("rescore_match", {
        p_match_id: matchId,
        p_position: match.current_position,
        p_answers: next.map((a, i) => ({
          position: a.position,
          answer_id: a.answerId,
          tier: state.answers[i].tier,
          delta: state.answers[i].delta,
          ball_after: state.answers[i].ballAfter,
          goal: state.answers[i].goal,
          by_verdict: a.byVerdict,
        })),
        p_match: { ball_pos: state.ballPosition, goals_for: state.goalsFor, goals_against: state.goalsAgainst },
      }),
    );
    if (ok) corrected++;
    else skipped++;
  }
  return { corrected, skipped };
}

async function rows(q: PromiseLike<{ data: any; error: { message: string } | null }>): Promise<any> {
  const r = await q;
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
