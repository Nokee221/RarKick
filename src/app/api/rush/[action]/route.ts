import { GameError } from "@/server/game";
import { handle, readJson } from "@/server/http";
import { answerRush, currentRush, nextRush, startRush } from "@/server/rush";
import { rushDeps, rushUser } from "@/server/rushDeps";

/** Put do vrha: start a run, next question or match, answer, and the current state. All but "start" send the run's id. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const now = Date.now();
    const { action } = await params;
    const [deps, user] = [rushDeps(), await rushUser()];
    const body = action === "start" ? {} : await readJson(request);
    switch (action) {
      case "start":
        return startRush(deps, user, now, Date.now);
      case "next":
        return nextRush(deps, user, body.run, now, Date.now);
      case "current":
        return currentRush(deps, user, body.run, now);
      case "answer":
        return answerRush(deps, user, { run: body.run, position: body.position, answer: body.answer }, now);
      default:
        throw new GameError("not_found", 404);
    }
  });
}
