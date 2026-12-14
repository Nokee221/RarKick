import { requireCron } from "@/server/cron";
import { runDaily } from "@/server/daily";
import { handle } from "@/server/http";

/** Background jobs may run for minutes (several model calls). */
export const maxDuration = 300;

/** The daily job (docs/ARCHITECTURE.md § 6). Called every ~10 min. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    return runDaily();
  });
}
