/**
 * "Zidare": match after match against harder and harder opponents, until the
 * first defeat (docs/ZIDARE.md). Each match uses the rules of the daily match
 * (match.ts) with its own config, so the ball and the goals work the same.
 */

import type { GameConfig, Tier } from "./config";
import type { QuestionCandidate } from "./dailySet";
import { shuffled } from "./random";

/** app_config "rush". Anything unreadable means the mode is closed. */
export interface RushSettings {
  open: boolean;
  runsPerDay: number;
}

export const DEFAULT_RUSH: RushSettings = { open: false, runsPerDay: 3 };

export function parseRush(value: unknown): RushSettings {
  if (!value || typeof value !== "object") return DEFAULT_RUSH;
  const v = value as Record<string, unknown>;
  const runs = Number.isInteger(v.runsPerDay) && (v.runsPerDay as number) > 0 ? (v.runsPerDay as number) : DEFAULT_RUSH.runsPerDay;
  return { open: v.open === true, runsPerDay: runs };
}

export const RUSH_QUESTIONS = 5;
/** Tries per question. An answer the list does not know costs a try, not the question: there is no VAR here. */
export const RUSH_TRIES = 3;
export const MATCHES_PER_WAVE = 2;

export interface Wave {
  name: string;
  answerSeconds: number;
  tierDeltas: Record<Tier, number>;
}

/** Tuned by simulation on the real answers of December 2026: about 4 wins for an average player, over 20 only for the best. */
export const WAVES: Wave[] = [
  { name: "Mahala", answerSeconds: 25, tierDeltas: { 0: -2, 1: 0, 2: 1, 3: 2, 4: 3 } },
  { name: "Mjesna liga", answerSeconds: 25, tierDeltas: { 0: -2, 1: -1, 2: 1, 3: 2, 4: 3 } },
  { name: "Druga liga", answerSeconds: 20, tierDeltas: { 0: -2, 1: -1, 2: 1, 3: 2, 4: 3 } },
  { name: "Prva liga", answerSeconds: 20, tierDeltas: { 0: -3, 1: -2, 2: 1, 3: 2, 4: 3 } },
  { name: "Evropa", answerSeconds: 15, tierDeltas: { 0: -3, 1: -2, 2: 1, 3: 2, 4: 3 } },
  { name: "Zid", answerSeconds: 15, tierDeltas: { 0: -3, 1: -3, 2: 0, 3: 1, 4: 3 } },
];

/** Index of the wave of match `no` (1-based). The last wave never ends. */
export function waveIndex(no: number): number {
  return Math.min(WAVES.length - 1, Math.floor((no - 1) / MATCHES_PER_WAVE));
}

export function rushConfig(no: number, base: GameConfig): GameConfig {
  const wave = WAVES[waveIndex(no)];
  return { ...base, questionsPerMatch: RUSH_QUESTIONS, answerSeconds: wave.answerSeconds, tierDeltas: wave.tierDeltas };
}

/**
 * Questions a rush match may use: only those already played in a daily match
 * of an earlier day. So the mode never shows a question of the competition
 * before its day, and the pool grows by itself.
 */
export function rushPool(candidates: QuestionCandidate[], today: string): QuestionCandidate[] {
  return candidates.filter((q) => q.lastUsedOn !== null && q.lastUsedOn < today);
}

/**
 * Picks `count` questions from different categories. `seen`: ids this player
 * already had, oldest first. Unseen questions come first, then the ones seen longest ago.
 */
export function pickRushQuestions(pool: QuestionCandidate[], seen: string[], count: number, random: () => number): string[] | null {
  const lastSeen = new Map(seen.map((id, i) => [id, i]));
  const byCategory = new Map<number, { id: string; at: number }>();
  for (const q of shuffled(pool, random)) {
    const at = lastSeen.get(q.id) ?? -1;
    const best = byCategory.get(q.categoryId);
    if (!best || at < best.at) byCategory.set(q.categoryId, { id: q.id, at });
  }
  if (byCategory.size < count) return null;
  return shuffled([...byCategory.values()], random)
    .sort((a, b) => a.at - b.at)
    .slice(0, count)
    .map((q) => q.id);
}
