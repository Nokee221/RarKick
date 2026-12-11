import { handle } from "@/server/http";
import { supabaseSession } from "@/lib/supabase/session";

export async function POST() {
  return handle(async () => {
    const supabase = await supabaseSession();
    await supabase.auth.signOut();
    return { ok: true };
  });
}
