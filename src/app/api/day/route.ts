import { getToday } from "@/server/game";
import { handle, repo } from "@/server/http";
import { currentUser } from "@/lib/supabase/session";

/** Today's opponent, and the player's club and match if signed in. */
export async function GET() {
  return handle(async () => {
    const user = await currentUser();
    const today = await getToday(repo(), user?.id ?? null, Date.now());
    return { ...today, signedIn: user !== null, suggestedName: user?.name ?? null };
  });
}
