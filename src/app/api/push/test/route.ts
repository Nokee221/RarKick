import { GameError } from "@/server/game";
import { handle, readJson, requireUser } from "@/server/http";
import { sendTest } from "@/server/push";

/** One test message to this phone, so the player sees at once that the reminder works. */
export async function POST(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const body = await readJson(request);
    if (typeof body.endpoint !== "string") throw new GameError("invalid_input", 400);
    return sendTest(userId, body.endpoint);
  });
}
