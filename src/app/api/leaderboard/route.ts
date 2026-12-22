import { getLeaderboard, parsePeriod } from "@/server/leaderboard";
import { handle, repo } from "@/server/http";
import { currentUserId } from "@/lib/supabase/session";

/** GET /api/leaderboard?period=month|all|competition */
export async function GET(request: Request) {
  return handle(async () => {
    const period = parsePeriod(new URL(request.url).searchParams.get("period"));
    return getLeaderboard(repo(), await currentUserId(), period, Date.now());
  });
}
