import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseSession } from "@/lib/supabase/session";
import { GOOGLE_COOKIE, GOOGLE_COOKIE_PATH, googleKeys, googleTokens, matchAttempt } from "@/server/googleSignIn";

/** Google returns the player here with a one-time code, exchanged for a session cookie. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const store = await cookies();
  const attempt = matchAttempt(store.get(GOOGLE_COOKIE)?.value, url.searchParams.get("state"));
  store.delete({ name: GOOGLE_COOKIE, path: GOOGLE_COOKIE_PATH });

  const keys = googleKeys();
  const code = url.searchParams.get("code");
  if (keys && attempt && code) {
    try {
      const tokens = await googleTokens(keys, url.origin, code, attempt.verifier);
      if (tokens) {
        const supabase = await supabaseSession();
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: tokens.idToken,
          access_token: tokens.accessToken,
          nonce: attempt.nonce,
        });
        if (!error) return NextResponse.redirect(`${url.origin}/`);
        console.error("Google sign-in: Supabase refused the token", error.code ?? error.message);
      }
    } catch (e) {
      console.error("Google sign-in failed", e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.redirect(`${url.origin}/?prijava=greska`);
}
