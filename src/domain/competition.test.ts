import { describe, expect, it } from "vitest";
import { competitionPhase, csvLine, parseCompetition } from "./competition";

const value = { name: "Takmičenje", from: "2027-01-02", to: "2027-02-01", excluded: ["a", 5] };

describe("competition", () => {
  it("reads the setting and ignores an incomplete one", () => {
    expect(parseCompetition(value)).toEqual({ ...value, excluded: ["a"] });
    expect(parseCompetition(undefined)).toBeNull();
    expect(parseCompetition({ ...value, name: " " })).toBeNull();
    expect(parseCompetition({ ...value, from: "2.1.2027" })).toBeNull();
    expect(parseCompetition({ ...value, to: "2027-01-01" })).toBeNull();
  });

  it("includes both the first and the last day", () => {
    expect(["2027-01-01", "2027-01-02", "2027-02-01", "2027-02-02"].map((d) => competitionPhase(value, d))).toEqual([
      "before", "running", "running", "over",
    ]);
  });

  it("writes safe CSV cells", () => {
    expect(csvLine([1, "FK A;B", 'Ime "X"', "=1+1", -3])).toBe(`1;"FK A;B";"Ime ""X""";'=1+1;-3`);
  });
});
