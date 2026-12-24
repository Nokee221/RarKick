import { describe, expect, it } from "vitest";
import { competitionPhase, csvLine, parseCompetition, tablePeriods } from "./competition";

const value = { name: "Januar", from: "2027-01-01", to: "2027-01-31", excluded: ["a", 5] };

describe("competition", () => {
  it("reads the setting and ignores an incomplete one", () => {
    expect(parseCompetition(value)).toEqual({ ...value, excluded: ["a"] });
    expect(parseCompetition(undefined)).toBeNull();
    expect(parseCompetition({ ...value, name: " " })).toBeNull();
    expect(parseCompetition({ ...value, from: "1.1.2027" })).toBeNull();
    expect(parseCompetition({ ...value, to: "2026-12-31" })).toBeNull();
  });

  it("includes both the first and the last day", () => {
    expect(["2026-12-31", "2027-01-01", "2027-01-31", "2027-02-01"].map((d) => competitionPhase(value, d))).toEqual([
      "before", "running", "running", "over",
    ]);
  });

  it("never shows the month and the competition side by side while it runs", () => {
    expect(tablePeriods("running")).toEqual(["competition"]);
    expect(tablePeriods("before")).toEqual(["month", "all"]);
    expect(tablePeriods("over")).toEqual(["month", "competition", "all"]);
    expect(tablePeriods(null)).toEqual(["month", "all"]);
  });

  it("writes safe CSV cells", () => {
    expect(csvLine([1, "FK A;B", 'Ime "X"', "=1+1", -3])).toBe(`1;"FK A;B";"Ime ""X""";'=1+1;-3`);
  });
});
