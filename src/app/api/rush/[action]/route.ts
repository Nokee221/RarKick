import { GameError } from "@/server/game";
import { handle, readJson } from "@/server/http";
import { answerRush, currentRush, nextRushQuestion, startRush } from "@/server/rush";
import { rushDeps, rushUser } from "@/server/rushDeps";

/** Zidare: start (or go on), next question, answer, and the state after a refresh. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const now = Date.now();
    const { action } = await params;
    const [deps, user] = [rushDeps(), await rushUser()];
    switch (action) {
      case "start":
        return startRush(deps, user, now, Date.now);
      case "next":
        return nextRushQuestion(deps, user, now, Date.now);
      case "current":
        return currentRush(deps, user, now);
      case "answer": {
        const body = await readJson(request);
        return answerRush(deps, user, { position: body.position, answer: body.answer }, now);
      }
      default:
        throw new GameError("not_found", 404);
    }
  });
}
