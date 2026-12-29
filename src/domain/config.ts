/**
 * Game configuration defaults.
 *
 * These mirror the `app_config` table described in docs/ARCHITECTURE.md.
 * In production the values are loaded from the database; the defaults here
 * keep the domain logic usable (and testable) without a database.
 */

import type { Competition } from "./competition";
import type { DuelSettings } from "./duel";
import type { Pause } from "./pause";
import { DEFAULT_RUSH, type RushSettings } from "./rush";

/** Rarity tier of a valid answer. 0 means wrong, unrecognized or timed out. */
export type Tier = 0 | 1 | 2 | 3 | 4;

export interface GameConfig {
  /** Share of players (0–1) at or above which an answer falls into a tier. */
  tierThresholds: { common: number; medium: number; rare: number };
  /** How far the ball moves for each tier. Positive = towards the opponent's goal. */
  tierDeltas: Record<Tier, number>;
  /** Ball position (±) at which a goal is scored. */
  goalDistance: number;
  questionsPerMatch: number;
  answerSeconds: number;
  answerGraceSeconds: number;
  questionRepeatDays: number;
  /** Minimum historical answers before real statistics replace the editorial tier. */
  statsMinAnswers: number;
  answerMaxLength: number;
  timezone: string;
  /** The prize competition, null when there is none. */
  competition: Competition | null;
  /** Days without a match, null when there are none. */
  pause: Pause | null;
  /** The "Put do vrha" mode; closed until opened in app_config. */
  rush: RushSettings;
  /** The "El Clasico" mode; null until its migration has run. */
  duel: DuelSettings | null;
}

export const DEFAULT_CONFIG: GameConfig = {
  tierThresholds: { common: 0.08, medium: 0.02, rare: 0.005 },
  tierDeltas: { 4: 3, 3: 2, 2: 1, 1: -1, 0: -2 },
  goalDistance: 3,
  questionsPerMatch: 8,
  answerSeconds: 25,
  answerGraceSeconds: 2,
  questionRepeatDays: 60,
  statsMinAnswers: 200,
  answerMaxLength: 60,
  timezone: "Europe/Sarajevo",
  competition: null,
  // Between the test matches and the prize competition.
  pause: { from: "2026-12-31", to: "2027-01-01" },
  rush: DEFAULT_RUSH,
  duel: null,
};
