import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { seededRandom } from "./random";
import { DEFAULT_RUSH, LEAGUES, league, leagueIndex, parseRush, pickRushQuestions, rushConfig, rushPool } from "./rush";

const q = (id: string, categoryId: number, lastUsedOn: string | null = "2027-01-01") => ({ id, categoryId, lastUsedOn });

describe("parseRush", () => {
  it("stays closed unless it is clearly open", () => {
    for (const v of [null, undefined, "open", {}, { open: "true" }]) expect(parseRush(v)).toEqual(DEFAULT_RUSH);
    expect(parseRush({ open: true, runsPerDay: 5, testers: ["a", 7] })).toEqual({ open: true, runsPerDay: 5, testers: ["a"] });
    expect(parseRush({ open: true, runsPerDay: 0 })).toEqual({ open: true, runsPerDay: 2, testers: [] });
  });
});

describe("leagues", () => {
  it("change after every two wins and never end", () => {
    expect([1, 2, 3, 4, 5, 15, 16, 17, 99].map(leagueIndex)).toEqual([0, 0, 1, 1, 2, 7, 7, 8, 49]);
    expect([1, 15, 17, 20, 21, 23, 99].map((no) => league(no).name)).toEqual(["Seoska livada", "Liga prvaka", "Mundijal", "Krov svijeta", "Legende igre 1", "Legende igre 2", "Legende igre 40"]);
  });

  it("each is harder than the one before, in something, and easier in nothing", () => {
    const hard = (no: number) => {
      const l = league(no);
      return [-l.answerSeconds, -l.tries, l.lead, ...([0, 1, 2, 3, 4] as const).map((t) => -l.tierDeltas[t])];
    };
    for (let i = 1; i < LEAGUES.length + 10; i++) {
      const [before, after] = [hard(i * 2), hard(i * 2 + 1)];
      after.forEach((v, k) => expect(v).toBeGreaterThanOrEqual(before[k]));
      expect(after.some((v, k) => v > before[k])).toBe(true);
    }
  });

  it("the second one plays by the rules of the daily match", () => {
    expect(rushConfig(3, DEFAULT_CONFIG)).toEqual(DEFAULT_CONFIG);
  });
});

describe("questions", () => {
  it("are all but those of today and tomorrow", () => {
    const pool = rushPool([q("a", 1, null), q("b", 1, "2027-01-14"), q("c", 1, "2027-01-15"), q("d", 1, "2027-01-16")], "2027-01-15");
    expect(pool.map((x) => x.id)).toEqual(["a", "b"]);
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
