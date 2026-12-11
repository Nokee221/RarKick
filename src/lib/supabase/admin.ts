import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "@/lib/env";

let client: SupabaseClient | undefined;

/**
 * Server-side Supabase client with the secret (sb_secret_) key.
 * It bypasses RLS, so it may only be used in API routes and server code;
 * `server-only` makes the build fail if a client component imports it.
 */
export function supabaseAdmin(): SupabaseClient {
  client ??= createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
