/**
 * Ball movement and goals (docs/GAME_DESIGN.md § 5).
 *
 * The ball sits on positions −goalDistance … +goalDistance. Reaching either end
 * scores, and the ball goes back to the centre; overshoot is not carried over.
 */

import { DEFAULT_CONFIG, type GameConfig, type Tier } from "./config";

export type Goal = "for" | "against" | null;

export interface BallMove {
  delta: number;
  /** Where the ball stands for the next question (0 after a goal). */
  position: number;
  /** Where to draw the ball for this answer's animation (on the goal line after a goal). */
  displayPosition: number;
  goal: Goal;
}

export function moveBall(position: number, tier: Tier, config: GameConfig = DEFAULT_CONFIG): BallMove {
  const delta = config.tierDeltas[tier];
  const target = position + delta;
  const limit = config.goalDistance;

  if (target >= limit) return { delta, position: 0, displayPosition: limit, goal: "for" };
  if (target <= -limit) return { delta, position: 0, displayPosition: -limit, goal: "against" };
  return { delta, position: target, displayPosition: target, goal: null };
}
