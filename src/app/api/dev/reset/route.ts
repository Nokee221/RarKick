import { PROBA, probaResetToday } from "@/server/proba";
import { requireDevDemo, resetTodayMatch } from "@/server/dev";
import { handle, requireUser } from "@/server/http";

/** "Resetuj demo dan": dev only, deletes today's match of the signed-in player. */
export async function POST() {
  return handle(async () => {
    if (PROBA) {
      probaResetToday(await requireUser());
      return { ok: true };
    }
    requireDevDemo();
    await resetTodayMatch(await requireUser(), Date.now());
    return { ok: true };
  });
}
