import { startMatch } from "@/server/game";
import { handle, repo, requireUser } from "@/server/http";

/** "Igraj": creates today's match (or resumes it) and starts the first question. */
export async function POST() {
  return handle(async () => startMatch(repo(), await requireUser(), Date.now(), Date.now));
}
