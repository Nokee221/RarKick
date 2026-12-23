/**
 * "Put do vrha": a village club wins its way from the meadow to the top of the
 * world, match after match, until the first match it does not win
 * (docs/PUT-DO-VRHA.md). Each match uses the rules of the daily match
 * (match.ts) with its own config, so the ball and the goals work the same.
 */

import type { GameConfig, Tier } from "./config";
import type { QuestionCandidate } from "./dailySet";
import { shuffled } from "./random";

/** app_config "rush". Anything unreadable means the mode is closed. */
export interface RushSettings {
  open: boolean;
  runsPerDay: number;
  /** User ids that may play while the mode is closed to everybody else. */
  testers: string[];
}

export function rushOpenFor(s: RushSettings, userId: string | null): boolean {
  return s.open || (userId !== null && s.testers.includes(userId));
}

export const DEFAULT_RUSH: RushSettings = { open: false, runsPerDay: 2, testers: [] };

export function parseRush(value: unknown): RushSettings {
  if (!value || typeof value !== "object") return DEFAULT_RUSH;
  const v = value as Record<string, unknown>;
  const runs = Number.isInteger(v.runsPerDay) && (v.runsPerDay as number) > 0 ? (v.runsPerDay as number) : DEFAULT_RUSH.runsPerDay;
  const testers = Array.isArray(v.testers) ? v.testers.filter((t): t is string => typeof t === "string") : [];
  return { open: v.open === true, runsPerDay: runs, testers };
}

export const RUSH_QUESTIONS = 8;
export const WINS_PER_LEAGUE = 2;

export interface League {
  name: string;
  /** Look of the ground, 1 (meadow) … 10 (top of the world); src/ui/Stage.tsx. */
  stage: number;
  answerSeconds: number;
  /** Tries per question. An answer the list does not know costs a try, not the question: there is no VAR here. */
  tries: number;
  tierDeltas: Record<Tier, number>;
  /** Goals the opponent starts with. */
  lead: number;
}

/** Tuned by simulation on the real answers of December 2026: about 3 wins for an average player, over 15 only for the best. */
export const LEAGUES: League[] = [
  { name: "Seoska livada", stage: 1, answerSeconds: 25, tries: 3, tierDeltas: { 0: -2, 1: 0, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Općinska liga", stage: 2, answerSeconds: 25, tries: 3, tierDeltas: { 0: -2, 1: -1, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Regionalna liga", stage: 3, answerSeconds: 22, tries: 2, tierDeltas: { 0: -2, 1: -1, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Druga liga", stage: 4, answerSeconds: 20, tries: 2, tierDeltas: { 0: -3, 1: -1, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Prva liga", stage: 5, answerSeconds: 18, tries: 2, tierDeltas: { 0: -3, 1: -2, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Premijer liga", stage: 6, answerSeconds: 16, tries: 1, tierDeltas: { 0: -3, 1: -2, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Evropa", stage: 7, answerSeconds: 15, tries: 1, tierDeltas: { 0: -3, 1: -3, 2: 1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Liga prvaka", stage: 8, answerSeconds: 14, tries: 1, tierDeltas: { 0: -3, 1: -3, 2: 0, 3: 2, 4: 3 }, lead: 0 },
  { name: "Mundijal", stage: 9, answerSeconds: 13, tries: 1, tierDeltas: { 0: -3, 1: -3, 2: -1, 3: 2, 4: 3 }, lead: 0 },
  { name: "Krov svijeta", stage: 10, answerSeconds: 12, tries: 1, tierDeltas: { 0: -3, 1: -3, 2: -1, 3: 1, 4: 3 }, lead: 0 },
];

/** Index of the league of match `no` (1-based). It has no end: after the last named league come the legends. */
export function leagueIndex(no: number): number {
  return Math.floor((no - 1) / WINS_PER_LEAGUE);
}

/** "Legende igre 1, 2, 3 …": less time, and the opponent starts with a goal more each time. */
export function league(no: number): League {
  const i = leagueIndex(no);
  if (i < LEAGUES.length) return LEAGUES[i];
  const legend = i - LEAGUES.length + 1;
  const last = LEAGUES[LEAGUES.length - 1];
  return { ...last, name: `Legende igre ${legend}`, answerSeconds: Math.max(10, last.answerSeconds - legend), lead: legend };
}

export function rushConfig(no: number, base: GameConfig): GameConfig {
  const { answerSeconds, tierDeltas } = league(no);
  return { ...base, questionsPerMatch: RUSH_QUESTIONS, answerSeconds, tierDeltas };
}

/**
 * Questions a rush match may use: all of them, except those of a prepared daily
 * match (today and tomorrow), so nobody meets a question here hours before it counts.
 */
export function rushPool(candidates: QuestionCandidate[], today: string): QuestionCandidate[] {
  return candidates.filter((q) => q.lastUsedOn === null || q.lastUsedOn < today);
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
