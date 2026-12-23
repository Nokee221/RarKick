import { describe, expect, it } from "vitest";
import { addSpend, canSpend, DAILY_LIMIT_USD, SECOND_LIMIT_USD, spendFor, verdictsDue } from "./aiBudget";

const TODAY = "2027-01-02";

describe("daily AI limit", () => {
  it("starts from zero each day and keeps today's amount", () => {
    const stored = { date: TODAY, usd: 0.15, secondUsd: 0.05, lastRun: 5 };
    expect(spendFor(stored, TODAY)).toEqual(stored);
    expect(spendFor(stored, "2027-01-03")).toMatchObject({ usd: 0, secondUsd: 0, lastRun: 0 });
    expect(spendFor(undefined, TODAY).usd).toBe(0);
  });

  it("treats a damaged record of today as used up", () => {
    const s = spendFor({ date: TODAY, usd: "x" }, TODAY);
    expect(canSpend(s, 0.0001, false)).toBe(false);
  });

  it("refuses a request whose worst case passes the limit", () => {
    const s = addSpend(spendFor(null, TODAY), DAILY_LIMIT_USD - 0.01, false);
    expect(canSpend(s, 0.009, false)).toBe(true);
    expect(canSpend(s, 0.011, false)).toBe(false);
  });

  it("leaves the first model its part", () => {
    const s = addSpend(spendFor(null, TODAY), SECOND_LIMIT_USD, true);
    expect(canSpend(s, 0.01, true)).toBe(false);
    expect(canSpend(s, 0.01, false)).toBe(true);
  });

  it("runs once an hour, and at once on a new day", () => {
    const now = Date.UTC(2027, 0, 2, 12);
    const s = { ...spendFor(null, TODAY), lastRun: now };
    expect(verdictsDue(s, now + 10 * 60_000)).toBe(false);
    expect(verdictsDue(s, now + 60 * 60_000)).toBe(true);
    expect(verdictsDue(spendFor(s, "2027-01-03"), now + 60_000)).toBe(true);
  });
});
