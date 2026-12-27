import { duelOpenFor } from "@/domain/duel";
import { getToday } from "@/server/game";
import { handle, repo, warmLater } from "@/server/http";
import { rushTeaser } from "@/server/rush";
import { rushDeps } from "@/server/rushDeps";
import { currentUser } from "@/lib/supabase/session";

/** Today's opponent, and the player's club and match if signed in. */
export async function GET() {
  return handle(async () => {
    const user = await currentUser();
    const db = repo();
    const today = await getToday(db, user?.id ?? null, Date.now());
    warmLater();
    // The extra mode must never take the daily match down with it.
    const rush = await rushTeaser(rushDeps(), user?.id ?? null).catch((e) => {
      console.error("put do vrha:", e);
      return null;
    });
    const config = await db.getConfig();
    // Not even mentioned to players it is closed to.
    const duel = duelOpenFor(config.duel, config.rush.testers, user?.id ?? null) ? { duel: true } : {};
    return { ...today, rush, ...duel, ...(user?.admin ? { admin: true } : {}), signedIn: user !== null, suggestedName: user?.name ?? null };
  });
}
