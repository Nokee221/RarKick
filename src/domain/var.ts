/**
 * VAR: an answer the list does not recognize counts as a Kiks for now and is
 * checked later (AI verdict, docs/GAME_DESIGN.md § 10). If it is accepted, the
 * match is replayed with the new tier.
 */

import type { Tier } from "./config";

/**
 * pending:  waiting for a verdict; the result may still change.
 * accepted: the answer was accepted later and the match was corrected.
 * rejected: the answer is wrong; the Kiks stays.
 * closed:   no accepted verdict before the day closed; the result is final.
 */
export type VarStatus = "pending" | "accepted" | "rejected" | "closed";

export function varStatus(
  answer: { tier: Tier; timedOut: boolean; normalized: string; byVerdict?: boolean },
  verdict: string | null | undefined,
  dayFinal: boolean,
): VarStatus | null {
  if (answer.byVerdict && answer.tier > 0) return "accepted";
  // Timeouts and empty answers are an ordinary Kiks, not checked.
  if (answer.tier !== 0 || answer.timedOut || answer.normalized === "") return null;
  if (verdict === "wrong") return "rejected";
  return dayFinal ? "closed" : "pending";
}
