import { requireDevDemo } from "@/server/dev";
import { GameError } from "@/server/game";
import { handle } from "@/server/http";
import { supabaseSession } from "@/lib/supabase/session";

/** "Uđi kao demo igrač": dev only, signs in the demo user (sets session cookies). */
export async function POST() {
  return handle(async () => {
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
