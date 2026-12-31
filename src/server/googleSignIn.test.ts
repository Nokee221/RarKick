import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { googleKeys, googleTokens, googleUrl, matchAttempt, newAttempt } from "./googleSignIn";

const keys = { id: "klijent", secret: "tajna" };
const origin = "https://dnevniderbi.com";

describe("Google sign-in", () => {
  it("is used only when both keys are set", () => {
    expect(googleKeys({})).toBeNull();
    expect(googleKeys({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: " " })).toBeNull();
    expect(googleKeys({ GOOGLE_CLIENT_ID: " a ", GOOGLE_CLIENT_SECRET: "b" })).toEqual({ id: "a", secret: "b" });
  });

  it("sends the player to Google with our own return address and no secrets", () => {
    const attempt = newAttempt();
    const link = googleUrl(keys, origin, attempt);
    const q = new URL(link).searchParams;
    expect(new URL(link).host).toBe("accounts.google.com");
    expect(q.get("redirect_uri")).toBe("https://dnevniderbi.com/auth/google/callback");
    expect(q.get("state")).toBe(attempt.state);
    expect(q.get("nonce")).toBe(createHash("sha256").update(attempt.nonce).digest("hex"));
    expect(q.get("code_challenge")).toBe(createHash("sha256").update(attempt.verifier).digest("base64url"));
    for (const secret of [keys.secret, attempt.nonce, attempt.verifier]) expect(link).not.toContain(secret);
  });

  it("makes a new attempt every time", () => {
    expect(newAttempt().state).not.toBe(newAttempt().state);
  });

  it("accepts only the answer that belongs to the attempt", () => {
    const attempt = newAttempt();
    const cookie = JSON.stringify(attempt);
    expect(matchAttempt(cookie, attempt.state)).toEqual(attempt);
    expect(matchAttempt(cookie, newAttempt().state)).toBeNull();
    expect(matchAttempt(cookie, "kratko")).toBeNull();
    expect(matchAttempt(cookie, null)).toBeNull();
    expect(matchAttempt(undefined, attempt.state)).toBeNull();
    for (const bad of ["nije json", "null", "{}", '{"state":"a"}']) expect(matchAttempt(bad, "a")).toBeNull();
  });

  it("exchanges the code for tokens", async () => {
    const send = vi.fn(async () => Response.json({ id_token: "id", access_token: "pristup" }));
    expect(await googleTokens(keys, origin, "kod", "provjera", send as unknown as typeof fetch)).toEqual({ idToken: "id", accessToken: "pristup" });
    const [, init] = send.mock.calls[0] as unknown as [string, { body: URLSearchParams }];
    expect(Object.fromEntries(init.body)).toMatchObject({ code: "kod", code_verifier: "provjera", redirect_uri: `${origin}/auth/google/callback` });
  });

  it("gives nothing when Google refuses or answers with something else", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const refuse = async () => Response.json({ error: "invalid_grant" }, { status: 400 });
    const html = async () => new Response("<html>", { status: 502 });
    for (const send of [refuse, html]) expect(await googleTokens(keys, origin, "kod", "v", send as unknown as typeof fetch)).toBeNull();
    log.mockRestore();
  });
});
