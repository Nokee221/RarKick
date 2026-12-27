import { startMatch } from "@/server/game";
import { handle, repo, requireUser, warmLater } from "@/server/http";

/** "Igraj": creates today's match (or resumes it) and starts the first question. */
export async function POST() {
  return handle(async () => {
    const m = await startMatch(repo(), await requireUser(), Date.now(), Date.now);
    warmLater();
    return m;
  });
}
