import { cookies } from "next/headers";
import { GameError } from "@/server/game";
import { handle, readJson } from "@/server/http";
import { PROBA, PROBA_COOKIE, PROBA_KINDS, probaStart, type ProbaKind } from "@/server/proba";

/** Starts the trial over with the chosen player. Only in `npm run proba`. */
export async function POST(request: Request) {
  return handle(async () => {
    if (!PROBA) throw new GameError("not_found", 404);
    const { kind } = await readJson(request);
    if (!PROBA_KINDS.includes(kind as ProbaKind)) throw new GameError("invalid_input", 400);
    probaStart(kind as ProbaKind);
    (await cookies()).set(PROBA_COOKIE, "1", { path: "/", httpOnly: true, sameSite: "lax" });
    return { ok: true };
  });
}
