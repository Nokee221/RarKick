import { overview, requireAdmin } from "@/server/admin";
import { handle } from "@/server/http";

/** GET: question stock per category, how many days it lasts, VAR items waiting. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return overview();
  });
}
