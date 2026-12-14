import { runVerdicts } from "@/server/aiVerdicts";
import { requireCron } from "@/server/cron";
import { handle } from "@/server/http";

/** AI verdicts on unrecognized answers, then match corrections. Called every ~10 min. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    return runVerdicts();
  });
}
