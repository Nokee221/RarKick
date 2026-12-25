import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireEnv } from "@/lib/env";
import { PROBA, PROBA_COOKIE, PROBA_USER } from "@/server/proba";

/**
 * Per-request Supabase client that reads the signed-in user's session from
 * cookies. Uses the publishable key: it is only for authentication, all data
 * access goes through supabaseAdmin().
 */
export async function supabaseSession() {
  const store = await cookies();
  return createServerClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  /** Name from the sign-in provider, to pre-fill "Ime na tabeli". */
  name: string | null;
  /** app_metadata.role = 'admin', set in Supabase (users cannot change app_metadata). */
  admin: boolean;
}

/** The signed-in user, verified from the session token, or null. */
export async function currentUser(): Promise<SessionUser | null> {
  if (PROBA) return (await cookies()).has(PROBA_COOKIE) ? { id: PROBA_USER, name: "Kenan", admin: false } : null;
  const supabase = await supabaseSession();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const meta = (data.claims.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  const app = (data.claims.app_metadata ?? {}) as Record<string, unknown>;
  return { id: data.claims.sub, name, admin: app.role === "admin" };
}

export async function currentUserId(): Promise<string | null> {
  return (await currentUser())?.id ?? null;
}
