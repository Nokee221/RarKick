import { parseSubscription } from "@/domain/reminder";
import { GameError } from "@/server/game";
import { handle, readJson, requireUser } from "@/server/http";
import { deleteSubscription, saveSubscription } from "@/server/push";

/** Turns the daily reminder on for this phone/browser. */
export async function POST(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const sub = parseSubscription(await readJson(request));
    if (!sub) throw new GameError("invalid_input", 400);
    return saveSubscription(userId, sub);
  });
}

/** Turns it off again. */
export async function DELETE(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const body = await readJson(request);
    if (typeof body.endpoint !== "string") throw new GameError("invalid_input", 400);
    return deleteSubscription(userId, body.endpoint);
  });
}
