import { describe, expect, it } from "vitest";
import { checkDailySet, parseAnswer, parseQuestion, parseVerdict, spellingConflict, spellings, type SetCandidate } from "./admin";

describe("admin input", () => {
  it("cleans and checks a question", () => {
    expect(parseQuestion({ prompt: "  Navedi   planetu ", shortLabel: "Planeta", categoryId: 4 })).toEqual({
      value: { prompt: "Navedi planetu", shortLabel: "Planeta", categoryId: 4 },
      errors: {},
    });
    expect(Object.keys(parseQuestion({ prompt: "Ko?", shortLabel: "x", categoryId: 0 }).errors).sort()).toEqual([
      "categoryId",
      "prompt",
      "shortLabel",
    ]);
  });

  it("checks an answer and drops empty and repeated aliases", () => {
    const { value, errors } = parseAnswer({ canonical: "Bosna i Hercegovina", tier: 1, aliases: ["BiH", " bih ", "", "BiH"] });
    expect(errors).toEqual({});
    expect(value.aliases).toEqual(["BiH", "bih"]);
    expect(spellings(value)).toEqual(["bosna i hercegovina", "bih"]);
    expect(parseAnswer({ canonical: "!!", tier: 5 }).errors).toMatchObject({ canonical: expect.any(String), tier: expect.any(String) });
  });

  it("finds a spelling shared by two answers", () => {
    const a = { id: "1", canonical: "Mars", aliases: ["crvena planeta"], editorialTier: 1 as const };
    const b = { id: "2", canonical: "Venera", aliases: ["Crvena planeta"], editorialTier: 2 as const };
    expect(spellingConflict([a])).toBeNull();
    expect(spellingConflict([a, b])).toBe("Zapis „crvena planeta\" već pripada odgovoru „Mars\".");
  });

  it("accepts a daily set of 8 different approved questions and warns about repeated categories", () => {
    const qs: SetCandidate[] = Array.from({ length: 9 }, (_, i) => ({ id: `q${i}`, status: "approved", categoryId: i < 7 ? i + 1 : 1 }));
    const ids = qs.slice(0, 8).map((q) => q.id);
    expect(checkDailySet(ids, qs)).toEqual({ error: null, warning: "Pitanja su iz 7 kategorija; preporuka je 8 različitih." });
    expect(checkDailySet(ids.slice(1), qs).error).toMatch(/tačno 8/);
    expect(checkDailySet([...ids.slice(1), "q1"], qs).error).toMatch(/dva puta/);
    expect(checkDailySet(ids, qs.map((q) => (q.id === "q3" ? { ...q, status: "draft" } : q))).error).toMatch(/odobrena/);
  });

  it("parses verdicts", () => {
    expect(parseVerdict({ verdict: "alias", answerId: "a1" })).toEqual({ verdict: "alias", answerId: "a1" });
    expect(parseVerdict({ verdict: "new", canonical: " Jupiter ", tier: 3 })).toEqual({ verdict: "new", canonical: "Jupiter", tier: 3 });
    expect(parseVerdict({ verdict: "wrong" })).toEqual({ verdict: "wrong" });
    expect(parseVerdict({ verdict: "new", canonical: "Jupiter", tier: 9 })).toBeNull();
    expect(parseVerdict({ verdict: "unsure" })).toBeNull();
  });
});
