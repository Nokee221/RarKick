import { NextResponse } from "next/server";
import { supabaseSession } from "@/lib/supabase/session";

/** Google sends the player back here with a one-time code, exchanged for a session cookie. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await supabaseSession();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${url.origin}/`);
  }
  return NextResponse.redirect(`${url.origin}/?prijava=greska`);
}
