import { describe, expect, it } from "vitest";
import { varStatus } from "./var";

const typed = { tier: 0 as const, timedOut: false, normalized: "sutjeska" };

describe("varStatus", () => {
  it("leaves recognized answers, timeouts and empty answers out of VAR", () => {
    expect(varStatus({ tier: 2, timedOut: false, normalized: "drina" }, null, false)).toBeNull();
    expect(varStatus({ tier: 0, timedOut: true, normalized: "drina" }, null, false)).toBeNull();
    expect(varStatus({ tier: 0, timedOut: false, normalized: "" }, null, false)).toBeNull();
  });

  it("is pending until a verdict, also for unsure and for an accepted verdict not replayed yet", () => {
    expect(varStatus(typed, null, false)).toBe("pending");
    expect(varStatus(typed, "unsure", false)).toBe("pending");
    expect(varStatus(typed, "alias", false)).toBe("pending");
  });

  it("shows the verdict", () => {
    expect(varStatus(typed, "wrong", false)).toBe("rejected");
    expect(varStatus({ tier: 3, timedOut: false, normalized: "sutjeska", byVerdict: true }, "new", false)).toBe("accepted");
  });

  it("is closed when the day closed without an accepted verdict", () => {
    expect(varStatus(typed, null, true)).toBe("closed");
    expect(varStatus(typed, "wrong", true)).toBe("rejected");
  });
});
