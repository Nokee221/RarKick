import { getToday } from "@/server/game";
import { handle, repo } from "@/server/http";
import { currentUserId } from "@/lib/supabase/session";

/** Today's opponent, and the player's club and match if signed in. */
export async function GET() {
  return handle(async () => getToday(repo(), await currentUserId(), Date.now()));
}
