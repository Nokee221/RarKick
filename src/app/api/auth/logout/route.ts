import { cookies } from "next/headers";
import { handle } from "@/server/http";
import { PROBA, PROBA_COOKIE } from "@/server/proba";
import { supabaseSession } from "@/lib/supabase/session";

export async function POST() {
  return handle(async () => {
    if (PROBA) {
      (await cookies()).delete(PROBA_COOKIE);
      return { ok: true };
    }
    const supabase = await supabaseSession();
    // Only this phone: the default would sign the player out everywhere.
    await supabase.auth.signOut({ scope: "local" });
    return { ok: true };
  });
}
