import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { resolveTier, tierFromShare } from "./tiers";

describe("tierFromShare", () => {
  it.each([
    [0.5, 1],
    [0.08, 1], // boundary belongs to the more common tier
    [0.0799, 2],
    [0.02, 2],
    [0.0199, 3],
    [0.005, 3],
    [0.0049, 4],
    [0, 4], // nobody has given it yet
  ])("share %f → tier %i", (share, tier) => {
    expect(tierFromShare(share)).toBe(tier);
  });
});

describe("resolveTier", () => {
  it("uses the editorial tier while the question has too little history", () => {
    expect(resolveTier({ editorialTier: 4, answerCount: 150, totalAnswers: 199 })).toEqual({
      tier: 4,
      source: "editorial",
    });
  });

  it("switches to real statistics at the configured minimum", () => {
    // 20 of 200 = 10 % → common, although the editor guessed "very rare".
    expect(resolveTier({ editorialTier: 4, answerCount: 20, totalAnswers: 200 })).toEqual({
      tier: 1,
      source: "stats",
    });
  });

  it("treats an answer nobody has given as very rare", () => {
    expect(resolveTier({ editorialTier: 2, answerCount: 0, totalAnswers: 5000 })).toEqual({
      tier: 4,
      source: "stats",
    });
  });

  it("respects a custom minimum", () => {
    const config = { ...DEFAULT_CONFIG, statsMinAnswers: 10 };
    expect(resolveTier({ editorialTier: 4, answerCount: 5, totalAnswers: 10 }, config).source).toBe("stats");
  });
});
