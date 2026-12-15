import { NextResponse } from "next/server";
import { supabaseSession } from "@/lib/supabase/session";

/** Starts Google sign-in through Supabase; the PKCE verifier is kept in a cookie. */
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const supabase = await supabaseSession();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) return NextResponse.redirect(`${origin}/?prijava=greska`);
  return NextResponse.redirect(data.url);
}
