import { runVerdicts } from "@/server/aiVerdicts";
import { requireCron } from "@/server/cron";
import { handle } from "@/server/http";

/** Background jobs may run for minutes (several model calls). */
export const maxDuration = 300;

/** AI verdicts on unrecognized answers, then match corrections. The daily job runs the same about once an hour; this route runs it now, within the same daily limit. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    // ?days=N looks further back (1–7), e.g. after the job was down for a while.
    const days = Number(new URL(request.url).searchParams.get("days") ?? 2);
    return runVerdicts({ days: Number.isFinite(days) ? days : 2, force: true });
  });
}
