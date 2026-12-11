import { currentMatch } from "@/server/game";
import { handle, repo, requireUser } from "@/server/http";

/** State after a page refresh. Never starts a timer. */
export async function GET() {
  return handle(async () => currentMatch(repo(), await requireUser(), Date.now()));
}
