/**
 * Balance simulation: plays many matches with an assumed distribution of
 * answer tiers, using the real match rules. Used to tune `tierDeltas` and
 * `goalDistance` (run `npm run simulate`).
 */

import { DEFAULT_CONFIG, type GameConfig, type Tier } from "./config";
import { createMatch, matchOutcome, startQuestion, submitAnswer } from "./match";

/** Probability of each tier, indexed 0 (wrong) … 4 (very rare). Must sum to 1. */
export type TierDistribution = [number, number, number, number, number];

export const PLAYER_PROFILES: Record<string, TierDistribution> = {
  slab: [0.2, 0.45, 0.25, 0.08, 0.02],
  prosjecan: [0.1, 0.35, 0.3, 0.18, 0.07],
  dobar: [0.05, 0.2, 0.3, 0.3, 0.15],
};

export interface SimulationSummary {
  matches: number;
  goalsPerMatch: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
}

/** Small deterministic PRNG (mulberry32) so simulations and tests are repeatable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickTier(dist: TierDistribution, random: () => number): Tier {
  let r = random();
  for (let tier = 0; tier < dist.length; tier++) {
    r -= dist[tier];
    if (r < 0) return tier as Tier;
  }
  return 4;
}

export function simulateMatches(
  dist: TierDistribution,
  matches: number,
  random: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
): SimulationSummary {
  let goals = 0;
  let wins = 0;
  let draws = 0;

  for (let m = 0; m < matches; m++) {
    let state = createMatch();
    while (state.status === "in_progress") {
      state = startQuestion(state, 0);
      const result = submitAnswer(state, { position: state.currentPosition, tier: pickTier(dist, random), now: 0 }, config);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    goals += state.goalsFor + state.goalsAgainst;
    const { outcome } = matchOutcome(state);
    if (outcome === "win") wins++;
    else if (outcome === "draw") draws++;
  }

  return {
    matches,
    goalsPerMatch: goals / matches,
    winRate: wins / matches,
    drawRate: draws / matches,
    lossRate: (matches - wins - draws) / matches,
  };
}
