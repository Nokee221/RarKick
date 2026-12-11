import { describe, expect, it } from "vitest";
import { PLAYER_PROFILES, seededRandom, simulateMatches } from "./simulate";

describe("simulateMatches", () => {
  it("is repeatable with the same seed", () => {
    const a = simulateMatches(PLAYER_PROFILES.prosjecan, 2_000, seededRandom(42));
    const b = simulateMatches(PLAYER_PROFILES.prosjecan, 2_000, seededRandom(42));
    expect(a).toEqual(b);
  });

  it("rates add up to 1", () => {
    const s = simulateMatches(PLAYER_PROFILES.dobar, 1_000, seededRandom(1));
    expect(s.winRate + s.drawRate + s.lossRate).toBeCloseTo(1, 10);
  });

  // Balance guard: these ranges hold the Phase 3 numbers (deltas +3/+2/+1/−1/−2, goal at ±3).
  // If a config change moves the game outside them, this test makes it visible.
  it("keeps the agreed balance for the three player profiles", () => {
    const n = 20_000;
    const weak = simulateMatches(PLAYER_PROFILES.slab, n, seededRandom(7));
    const average = simulateMatches(PLAYER_PROFILES.prosjecan, n, seededRandom(7));
    const good = simulateMatches(PLAYER_PROFILES.dobar, n, seededRandom(7));

    expect(average.winRate).toBeGreaterThan(0.5);
    expect(average.winRate).toBeLessThan(0.65);
    expect(average.goalsPerMatch).toBeGreaterThan(1.3);
    expect(average.goalsPerMatch).toBeLessThan(2);
    expect(weak.lossRate).toBeGreaterThan(average.lossRate);
    expect(good.winRate).toBeGreaterThan(0.85);
  });

  it("all wrong answers lose every match", () => {
    const s = simulateMatches([1, 0, 0, 0, 0], 100, seededRandom(3));
    expect(s.lossRate).toBe(1);
  });
});
