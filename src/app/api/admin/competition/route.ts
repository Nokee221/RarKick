import { competitionTable, requireAdmin } from "@/server/admin";
import { handle } from "@/server/http";

/** GET: the whole competition table with emails, to contact the winners. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return competitionTable();
  });
}
