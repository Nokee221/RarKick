import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseSession } from "@/lib/supabase/session";
import { GOOGLE_COOKIE, GOOGLE_COOKIE_PATH, GOOGLE_COOKIE_SECONDS, googleKeys, googleUrl, newAttempt } from "@/server/googleSignIn";

/** Starts Google sign-in: straight to Google, or through Supabase when the Google keys are not set. */
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;

  const keys = googleKeys();
  if (keys) {
    const attempt = newAttempt();
    (await cookies()).set(GOOGLE_COOKIE, JSON.stringify(attempt), {
      httpOnly: true,
      secure: origin.startsWith("https:"),
      sameSite: "lax",
      path: GOOGLE_COOKIE_PATH,
      maxAge: GOOGLE_COOKIE_SECONDS,
    });
    return NextResponse.redirect(googleUrl(keys, origin, attempt));
  }

  // The PKCE verifier is kept in a cookie; Supabase returns to /auth/callback.
  const supabase = await supabaseSession();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) return NextResponse.redirect(`${origin}/?prijava=greska`);
  return NextResponse.redirect(data.url);
}
