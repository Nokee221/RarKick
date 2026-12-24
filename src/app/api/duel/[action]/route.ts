import { answerDuel, duelState, enterDuel, leaveDuel, newDuel, rematchDuel } from "@/server/duel";
import { duelPlayer } from "@/server/duelDeps";
import { GameError } from "@/server/game";
import { handle, readJson } from "@/server/http";

/** El Clasico: 404 for everybody the mode is not open to. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const now = Date.now();
    const { action } = await params;
    const body = await readJson(request);
    const { deps, userId } = await duelPlayer(body.player);
    switch (action) {
      case "new":
        return newDuel(deps, userId, now);
      case "join":
        return enterDuel(deps, userId, body.code, now);
      case "state":
        return duelState(deps, userId, body.code, now);
      case "answer":
        return answerDuel(deps, userId, { code: body.code, step: body.step, answer: body.answer }, now);
      case "leave":
        return leaveDuel(deps, userId, body.code, now);
      case "rematch":
        return rematchDuel(deps, userId, body.code, now);
      default:
        throw new GameError("not_found", 404);
    }
  });
}
