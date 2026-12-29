import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { isPaused, pauseView } from "./pause";

describe("the pause before the prize competition", () => {
  const days = ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];

  it("covers 31 December and 1 January only", () => {
    expect(days.map((d) => isPaused(DEFAULT_CONFIG.pause, d))).toEqual([false, false, true, true, false]);
    expect(isPaused(null, "2026-12-31")).toBe(false);
  });

  it("is announced from the day before and names the next match", () => {
    const resumes = "2027-01-02";
    expect(days.map((d) => pauseView(DEFAULT_CONFIG.pause, d))).toEqual([null, { now: false, resumes }, { now: true, resumes }, { now: true, resumes }, null]);
  });
});
