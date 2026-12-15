import { describe, expect, it } from "vitest";
import { addDays, localDate, localMinutes, monthRange } from "./time";

describe("localDate", () => {
  it("switches day at midnight in Sarajevo, not UTC", () => {
    // 23:30 UTC on 10 Dec = 00:30 on 11 Dec in Sarajevo (UTC+1 in winter).
    expect(localDate(new Date("2026-12-10T23:30:00Z"), "Europe/Sarajevo")).toBe("2026-12-11");
    expect(localDate(new Date("2026-12-10T22:59:00Z"), "Europe/Sarajevo")).toBe("2026-12-10");
  });

  it("follows summer time (UTC+2)", () => {
    expect(localDate(new Date("2026-07-01T22:30:00Z"), "Europe/Sarajevo")).toBe("2026-07-02");
  });
});

describe("addDays / monthRange", () => {
  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -60)).toBe("2025-12-31");
  });

  it("returns the whole month, including leap February", () => {
    expect(monthRange("2026-12-11")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("localMinutes", () => {
  it("counts minutes since midnight in Sarajevo, winter and summer", () => {
    expect(localMinutes(new Date("2026-12-15T10:30:00Z"), "Europe/Sarajevo")).toBe(11 * 60 + 30);
    expect(localMinutes(new Date("2026-07-01T09:30:00Z"), "Europe/Sarajevo")).toBe(11 * 60 + 30);
    expect(localMinutes(new Date("2026-12-15T23:05:00Z"), "Europe/Sarajevo")).toBe(5);
  });
});
