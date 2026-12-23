import { getToday } from "@/server/game";
import { handle, repo } from "@/server/http";
import { rushTeaser } from "@/server/rush";
import { rushDeps } from "@/server/rushDeps";
import { currentUser } from "@/lib/supabase/session";

/** Today's opponent, and the player's club and match if signed in. */
export async function GET() {
  return handle(async () => {
    const user = await currentUser();
    const today = await getToday(repo(), user?.id ?? null, Date.now());
    // The extra mode must never take the daily match down with it.
    const rush = await rushTeaser(rushDeps(), user?.id ?? null).catch((e) => {
      console.error("put do vrha:", e);
      return null;
    });
    return { ...today, rush, signedIn: user !== null, suggestedName: user?.name ?? null };
  });
}
