import { describe, expect, it } from "vitest";
import { daysCovered } from "./stock";

describe("days the stock lasts", () => {
  it("needs enough categories every day", () => {
    expect(daysCovered([3, 3, 3, 3, 3, 3, 3], 8)).toBe(0);
    expect(daysCovered([1, 1, 1, 1, 1, 1, 1, 1], 8)).toBe(1);
    expect(daysCovered([5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 8)).toBe(6);
  });

  it("a full category does not make up for empty ones", () => {
    expect(daysCovered([30, 1, 1, 1, 1, 1, 1, 1], 8)).toBe(1);
    expect(daysCovered([], 8)).toBe(0);
  });
});
