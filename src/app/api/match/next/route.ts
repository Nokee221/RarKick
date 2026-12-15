import { nextQuestion } from "@/server/game";
import { handle, repo, requireUser } from "@/server/http";

/** "Sljedeće pitanje": starts the timer and sends the question. */
export async function POST() {
  return handle(async () => nextQuestion(repo(), await requireUser(), Date.now(), Date.now));
}
