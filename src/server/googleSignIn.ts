import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Google sign-in that returns to our own address, so Google's screen names
 * dnevniderbi.com and not the database. The ID token Google gives us is then
 * exchanged for a Supabase session (signInWithIdToken).
 *
 * Without the two keys the app falls back to the sign-in through Supabase.
 */

export const GOOGLE_COOKIE = "google-prijava";
export const GOOGLE_COOKIE_PATH = "/auth/google";
/** How long a player may stay on Google's screen. */
export const GOOGLE_COOKIE_SECONDS = 600;

export interface GoogleKeys {
  id: string;
  secret: string;
}

/** What has to survive the trip to Google and back; kept in a cookie scripts cannot read. */
export interface Attempt {
  state: string;
  nonce: string;
  verifier: string;
}

export function googleKeys(env: Record<string, string | undefined> = process.env): GoogleKeys | null {
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export const callbackUrl = (origin: string) => `${origin}/auth/google/callback`;

export function newAttempt(): Attempt {
  const random = () => randomBytes(32).toString("base64url");
  return { state: random(), nonce: random(), verifier: random() };
}

export function googleUrl(keys: GoogleKeys, origin: string, attempt: Attempt): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: keys.id,
    redirect_uri: callbackUrl(origin),
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    // Supabase compares this hash with the nonce it is given in signInWithIdToken.
    nonce: createHash("sha256").update(attempt.nonce).digest("hex"),
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/** The attempt from the cookie, only if Google's answer belongs to it. */
export function matchAttempt(cookie: string | undefined, state: string | null): Attempt | null {
  if (!cookie || !state) return null;
  let saved: Partial<Attempt> | null;
  try {
    saved = JSON.parse(cookie);
  } catch {
    return null;
  }
  if (typeof saved?.state !== "string" || typeof saved.nonce !== "string" || typeof saved.verifier !== "string") return null;
  const a = Buffer.from(saved.state);
  const b = Buffer.from(state);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { state: saved.state, nonce: saved.nonce, verifier: saved.verifier };
}

/** Exchanges Google's one-time code for tokens; null when Google refuses it. */
export async function googleTokens(
  keys: GoogleKeys,
  origin: string,
  code: string,
  verifier: string,
  send: typeof fetch = fetch,
): Promise<{ idToken: string; accessToken: string | undefined } | null> {
  const res = await send("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: keys.id,
      client_secret: keys.secret,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: callbackUrl(origin),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as { id_token?: string; access_token?: string; error?: string } | null;
  if (!res.ok || !body?.id_token) {
    console.error("Google sign-in: token refused", res.status, body?.error);
    return null;
  }
  return { idToken: body.id_token, accessToken: body.access_token };
}
