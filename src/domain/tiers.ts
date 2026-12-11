/**
 * Rarity tiers (docs/GAME_DESIGN.md § 4).
 *
 * 1 = Čest, 2 = Srednji, 3 = Rijedak, 4 = Vrlo rijedak. 0 is reserved for a
 * wrong, unrecognized or timed-out answer and never comes out of these functions.
 */

import { DEFAULT_CONFIG, type GameConfig, type Tier } from "./config";

export type AnswerTier = Exclude<Tier, 0>;

export const TIER_LABELS: Record<Tier, string> = {
  4: "Vrlo rijedak",
  3: "Rijedak",
  2: "Srednji",
  1: "Čest",
  0: "Netačno",
};

/** Tier for an answer given by `share` (0–1) of all players who answered the question. */
export function tierFromShare(
  share: number,
  thresholds: GameConfig["tierThresholds"] = DEFAULT_CONFIG.tierThresholds,
): AnswerTier {
  if (share >= thresholds.common) return 1;
  if (share >= thresholds.medium) return 2;
  if (share >= thresholds.rare) return 3;
  return 4;
}

export interface TierInput {
  editorialTier: AnswerTier;
  /** Historical count of players who gave this answer. */
  answerCount: number;
  /** Historical count of all answers to the question, wrong ones included. */
  totalAnswers: number;
}

export interface ResolvedTier {
  tier: AnswerTier;
  source: "stats" | "editorial";
}

/**
 * The tier frozen into the daily snapshot: real statistics once the question
 * has enough history, the editorial tier until then.
 */
export function resolveTier(input: TierInput, config: GameConfig = DEFAULT_CONFIG): ResolvedTier {
  if (input.totalAnswers >= config.statsMinAnswers && input.totalAnswers > 0) {
    const share = input.answerCount / input.totalAnswers;
    return { tier: tierFromShare(share, config.tierThresholds), source: "stats" };
  }
  return { tier: input.editorialTier, source: "editorial" };
}
