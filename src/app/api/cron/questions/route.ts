import { claudeQuestionModel, runQuestions } from "@/server/aiQuestions";
import { requireCron } from "@/server/cron";
import { handle } from "@/server/http";

/** Background jobs may run for minutes (several model calls). */
export const maxDuration = 300;

/** AI questions for categories short of stock. Called nightly; ?max=N (1–20, default 8 = one night, decision from Phase 4) per run. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    const max = Math.min(20, Math.max(1, Math.floor(Number(new URL(request.url).searchParams.get("max") ?? 8) || 8)));
    const { model, tokens } = claudeQuestionModel();
    const result = await runQuestions(model, max);
    return { ...result, tokens };
  });
}
