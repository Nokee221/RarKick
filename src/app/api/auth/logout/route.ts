import { handle } from "@/server/http";
import { supabaseSession } from "@/lib/supabase/session";

export async function POST() {
  return handle(async () => {
    const supabase = await supabaseSession();
    // Only this phone: the default would sign the player out everywhere.
    await supabase.auth.signOut({ scope: "local" });
    return { ok: true };
  });
}
