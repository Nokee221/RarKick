import { cookies } from "next/headers";
import { PROBA, PROBA_COOKIE } from "@/server/proba";
import { requireDevDemo } from "@/server/dev";
import { GameError } from "@/server/game";
import { handle } from "@/server/http";
import { supabaseSession } from "@/lib/supabase/session";

/** "Uđi kao demo igrač": dev only, signs in the demo user (sets session cookies). */
export async function POST() {
  return handle(async () => {
    if (PROBA) {
      (await cookies()).set(PROBA_COOKIE, "1", { path: "/", httpOnly: true, sameSite: "lax" });
      return { ok: true };
    }
    const { email, password } = requireDevDemo();
    const supabase = await supabaseSession();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      console.error("demo login:", error.message);
      throw new GameError("unauthorized", 401);
    }
    return { ok: true };
  });
}
