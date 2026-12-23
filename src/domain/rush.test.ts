import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { seededRandom } from "./random";
import { DEFAULT_RUSH, WAVES, parseRush, pickRushQuestions, rushConfig, rushPool, waveIndex } from "./rush";

const q = (id: string, categoryId: number, lastUsedOn: string | null = "2027-01-01") => ({ id, categoryId, lastUsedOn });

describe("parseRush", () => {
  it("stays closed unless it is clearly open", () => {
    for (const v of [null, undefined, "open", {}, { open: "true" }]) expect(parseRush(v)).toEqual(DEFAULT_RUSH);
    expect(parseRush({ open: true, runsPerDay: 5 })).toEqual({ open: true, runsPerDay: 5 });
    expect(parseRush({ open: true, runsPerDay: 0 })).toEqual({ open: true, runsPerDay: 3 });
  });
});

describe("waves", () => {
  it("get harder every two matches and the last one never ends", () => {
    expect([1, 2, 3, 4, 5, 11, 12, 99].map(waveIndex)).toEqual([0, 0, 1, 1, 2, 5, 5, 5]);
  });

  it("never get easier", () => {
    for (let i = 1; i < WAVES.length; i++) {
      expect(WAVES[i].answerSeconds).toBeLessThanOrEqual(WAVES[i - 1].answerSeconds);
      for (const t of [0, 1, 2, 3, 4] as const) expect(WAVES[i].tierDeltas[t]).toBeLessThanOrEqual(WAVES[i - 1].tierDeltas[t]);
    }
  });

  it("the second wave plays by the rules of the daily match", () => {
    expect(rushConfig(3, DEFAULT_CONFIG)).toEqual({ ...DEFAULT_CONFIG, questionsPerMatch: 5 });
  });
});

describe("questions", () => {
  it("come only from daily matches of earlier days", () => {
    const pool = rushPool([q("a", 1, null), q("b", 1, "2027-01-14"), q("c", 1, "2027-01-15"), q("d", 1, "2027-01-16")], "2027-01-15");
    expect(pool.map((x) => x.id)).toEqual(["b"]);
  });

  it("have different categories", () => {
    const pool = Array.from({ length: 24 }, (_, i) => q(`q${i}`, i % 6));
    for (let s = 0; s < 50; s++) {
      const ids = pickRushQuestions(pool, [], 5, seededRandom(s))!;
      expect(new Set(ids.map((id) => pool.find((x) => x.id === id)!.categoryId)).size).toBe(5);
    }
  });

  it("are new to the player as long as there are any, then the longest unseen", () => {
    const pool = [q("a1", 1), q("a2", 1), q("b1", 2), q("c1", 3)];
    for (let s = 0; s < 20; s++) {
      expect(pickRushQuestions(pool, ["a1", "b1"], 2, seededRandom(s))!.sort()).toEqual(["a2", "c1"]);
      expect(pickRushQuestions(pool, ["b1", "a1", "c1", "a2"], 1, seededRandom(s))).toEqual(["b1"]);
    }
  });

  it("are missing when there are too few categories", () => {
    expect(pickRushQuestions([q("a", 1), q("b", 1)], [], 2, seededRandom(1))).toBeNull();
  });
});
