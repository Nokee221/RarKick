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
    expect(parseSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "k", auth: "a" } })).toEqual({
      endpoint: "https://fcm.googleapis.com/fcm/send/x",
      p256dh: "k",
      auth: "a",
    });
  });
  it("rejects anything else", () => {
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription({ endpoint: "http://x", keys: { p256dh: "k", auth: "a" } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: {} })).toBeNull();
  });
  it("takes only addresses of real push services", () => {
    const keys = { p256dh: "k", auth: "a" };
    for (const ok of ["https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-am3p.notify.windows.com/w/?token=x"]) {
      expect(parseSubscription({ endpoint: ok, keys })).not.toBeNull();
    }
    for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.test/x", "https://evilpush.apple.com/x", "https://fcm.googleapis.com:8443/x", "nije adresa"]) {
      expect(parseSubscription({ endpoint: bad, keys })).toBeNull();
    }
  });
});
