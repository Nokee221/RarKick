import { answerQuestion } from "@/server/game";
import { handle, readJson, repo, requireUser } from "@/server/http";

/** Body: { position: number, answer: string } */
export async function POST(request: Request) {
  return handle(async () => {
    const now = Date.now(); // the answer's arrival time, before any slow work
    const userId = await requireUser();
    const body = await readJson(request);
    return answerQuestion(repo(), userId, { position: body.position, answer: body.answer }, now);
  });
}
