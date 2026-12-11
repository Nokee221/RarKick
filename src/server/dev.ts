import "server-only";

import { localDate } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { GameError } from "./game";
import { repo } from "./http";

/**
 * Demo tools exist only in `npm run dev` with DEMO_EMAIL set (test database).
 * In a production build these routes answer 404.
 */
export function requireDevDemo(): { email: string; password: string } {
  const email = process.env.DEMO_EMAIL;
  const password = process.env.DEMO_PASSWORD;
  if (process.env.NODE_ENV !== "development" || !email || !password) throw new GameError("not_found", 404);
  return { email, password };
}

/** Deletes the user's match for today so the demo can be played again. */
export async function resetTodayMatch(userId: string, now: number): Promise<void> {
  const config = await repo().getConfig();
  const date = localDate(new Date(now), config.timezone);
  const { error } = await supabaseAdmin().from("matches").delete().eq("user_id", userId).eq("date", date);
  if (error) throw new Error(error.message);
}
