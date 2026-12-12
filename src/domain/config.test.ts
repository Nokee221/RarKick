import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/domain/config";

describe("DEFAULT_CONFIG", () => {
  it("uses the movement table agreed in Phase 3", () => {
    expect(DEFAULT_CONFIG.tierDeltas).toEqual({ 4: 3, 3: 2, 2: 1, 1: -1, 0: -2 });
    expect(DEFAULT_CONFIG.goalDistance).toBe(3);
  });

  it("orders the rarity thresholds from common to rare", () => {
    const { common, medium, rare } = DEFAULT_CONFIG.tierThresholds;
    expect(common).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(rare);
  });

  it("plays 8 questions of 20 seconds in Europe/Sarajevo time", () => {
    expect(DEFAULT_CONFIG.questionsPerMatch).toBe(8);
    expect(DEFAULT_CONFIG.answerSeconds).toBe(20);
    expect(DEFAULT_CONFIG.timezone).toBe("Europe/Sarajevo");
  });
});
