import { listDays, requireAdmin } from "@/server/admin";
import { handle } from "@/server/http";

/** GET: the next 14 days with their sets. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return listDays();
  });
}
