import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { moveBall } from "./ball";

describe("moveBall", () => {
  it.each([
    [0, 4, 3, "for"],
    [0, 3, 2, null],
    [0, 2, 1, null],
    [0, 1, -1, null],
    [0, 0, -2, null], // a single wrong answer from the centre is not a goal
  ] as const)("from %i with tier %i moves %i (goal: %s)", (start, tier, delta, goal) => {
    const move = moveBall(start, tier);
    expect(move.delta).toBe(delta);
    expect(move.goal).toBe(goal);
  });

  it("scores and resets to the centre when the ball reaches +3", () => {
    expect(moveBall(1, 3)).toEqual({ delta: 2, position: 0, displayPosition: 3, goal: "for" });
  });

  it("does not carry overshoot past the goal", () => {
    expect(moveBall(2, 4)).toEqual({ delta: 3, position: 0, displayPosition: 3, goal: "for" });
  });

  it("gives the opponent a goal at −3", () => {
    expect(moveBall(-1, 0)).toEqual({ delta: -2, position: 0, displayPosition: -3, goal: "against" });
    expect(moveBall(-2, 1)).toEqual({ delta: -1, position: 0, displayPosition: -3, goal: "against" });
  });

  it("keeps the ball in play between the goals", () => {
    expect(moveBall(-2, 4)).toEqual({ delta: 3, position: 1, displayPosition: 1, goal: null });
  });

  it("follows a configured table and goal distance", () => {
    const config = { ...DEFAULT_CONFIG, goalDistance: 4, tierDeltas: { ...DEFAULT_CONFIG.tierDeltas, 0: -3 } };
    expect(moveBall(0, 4, config).goal).toBeNull();
    expect(moveBall(-1, 0, config)).toMatchObject({ goal: "against", displayPosition: -4 });
  });
});
