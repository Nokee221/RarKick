import { describe, expect, it } from "vitest";
import { parseSubscription, reminderMessage, reminderTargets } from "./reminder";

describe("reminderTargets", () => {
  it("skips players who already started today's match", () => {
    const subs = [
      { endpoint: "a", user_id: "u1" },
      { endpoint: "b", user_id: "u2" },
      { endpoint: "c", user_id: "u2" },
    ];
    expect(reminderTargets(subs, ["u1"]).map((s) => s.endpoint)).toEqual(["b", "c"]);
    expect(reminderTargets(subs, ["u1", "u2"])).toEqual([]);
  });
});

describe("reminderMessage", () => {
  it("names the opponent when known", () => {
    expect(reminderMessage("FK Bedem").body).toContain("FK Bedem");
    expect(reminderMessage(null).body).toBe("Današnja utakmica te čeka!");
  });
});

describe("parseSubscription", () => {
  it("accepts a browser subscription", () => {
    expect(parseSubscription({ endpoint: "https://push.example/x", keys: { p256dh: "k", auth: "a" } })).toEqual({
      endpoint: "https://push.example/x",
      p256dh: "k",
      auth: "a",
    });
  });
  it("rejects anything else", () => {
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription({ endpoint: "http://x", keys: { p256dh: "k", auth: "a" } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://x", keys: {} })).toBeNull();
  });
});
