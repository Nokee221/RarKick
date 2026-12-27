import "server-only";

import { after, connection } from "next/server";
import { currentUserId } from "@/lib/supabase/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { GameError, warmDay } from "./game";
import { PROBA, probaRepo } from "./proba";
import type { GameRepo } from "./repo";
import { SupabaseRepo } from "./supabaseRepo";

export function repo(): GameRepo {
  return PROBA ? probaRepo() : new SupabaseRepo(supabaseAdmin());
}

/** After the reply: gets the day's lists ready, so the next answer finds them in memory. */
export function warmLater(): void {
  after(() => warmDay(repo(), Date.now()).catch((e) => console.error("warm:", e)));
}

const NO_STORE = { "Cache-Control": "private, no-store" };

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: NO_STORE });
}

/** Wraps a route: turns GameError into a JSON error, hides everything else. */
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  // Game responses depend on the user and the clock: never prerender them.
  await connection();
  try {
    return json(await fn());
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.code, details: e.details ?? null }, e.status);
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}

export async function requireUser(): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new GameError("unauthorized", 401);
  return userId;
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new GameError("invalid_input", 400);
}
