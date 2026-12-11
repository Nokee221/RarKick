import { describe, expect, it } from "vitest";
import { NotEnoughQuestionsError, pickDailyQuestions, type QuestionCandidate } from "./dailySet";
import { pickOpponent } from "./opponent";
import { seededRandom } from "./random";

const opts = { date: "2026-12-11", repeatDays: 60, count: 8 };

function pool(categories: number, perCategory = 2, lastUsedOn: string | null = null): QuestionCandidate[] {
  return Array.from({ length: categories * perCategory }, (_, i) => ({
    id: `q${i}`,
    categoryId: i % categories,
    lastUsedOn,
  }));
}

describe("pickDailyQuestions", () => {
  it("picks eight questions from eight different categories", () => {
    const candidates = pool(10);
    const ids = pickDailyQuestions(candidates, opts, seededRandom(1));
    expect(ids).toHaveLength(8);
    const categories = ids.map((id) => candidates.find((q) => q.id === id)!.categoryId);
    expect(new Set(categories).size).toBe(8);
  });

  it("skips questions used in the last 60 days", () => {
    const recent = pool(10, 1, "2026-11-01");
    const fresh = pool(7, 1).map((q) => ({ ...q, id: `fresh-${q.id}` }));
    expect(() => pickDailyQuestions([...recent, ...fresh], opts, seededRandom(1))).toThrow(NotEnoughQuestionsError);

    // Exactly 60 days ago is allowed again.
    const old = pool(10, 1, "2026-10-12");
    expect(pickDailyQuestions(old, opts, seededRandom(1))).toHaveLength(8);
  });

  it("prefers never-used questions within a category", () => {
    const candidates: QuestionCandidate[] = [
      ...pool(8, 1, "2026-01-01").map((q) => ({ ...q, id: `used-${q.id}` })),
      ...pool(8, 1, null).map((q) => ({ ...q, id: `new-${q.id}` })),
    ];
    const ids = pickDailyQuestions(candidates, opts, seededRandom(5));
    expect(ids.every((id) => id.startsWith("new-"))).toBe(true);
  });

  it("is repeatable for the same random seed", () => {
    const candidates = pool(12, 3);
    expect(pickDailyQuestions(candidates, opts, seededRandom(9))).toEqual(
      pickDailyQuestions(candidates, opts, seededRandom(9)),
    );
  });
});

describe("pickOpponent", () => {
  it("is fixed for a date and changes between dates", () => {
    expect(pickOpponent("2026-12-11", [1, 2, 3])).toEqual(pickOpponent("2026-12-11", [1, 2, 3]));
    const week = new Set(["11", "12", "13", "14", "15", "16", "17"].map((d) => pickOpponent(`2026-12-${d}`, []).name));
    expect(week.size).toBeGreaterThan(3);
  });

  it("works without crests", () => {
    const o = pickOpponent("2026-12-11", []);
    expect(o.crestId).toBeNull();
    expect(o.color).toBeGreaterThanOrEqual(0);
    expect(o.color).toBeLessThan(8);
  });
});
