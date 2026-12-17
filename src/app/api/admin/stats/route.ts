import { requireAdmin, stats } from "@/server/admin";
import { handle } from "@/server/http";

/** GET: players, activity and how answers go, for the admin "Statistika" tab. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return stats();
  });
}
