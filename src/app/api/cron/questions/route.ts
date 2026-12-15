import { claudeQuestionModel, runQuestions } from "@/server/aiQuestions";
import { AI_MODEL, AI_MODEL_SONNET } from "@/server/claude";
import { requireCron } from "@/server/cron";
import { handle } from "@/server/http";

/** Background jobs may run for minutes (several model calls). */
export const maxDuration = 300;

/** AI questions for categories short of stock. Called nightly; ?max=N (1–20, default 8 = one night, decision from Phase 4) per run. */
export async function POST(request: Request) {
  return handle(async () => {
    requireCron(request);
    const params = new URL(request.url).searchParams;
    const max = Math.min(20, Math.max(1, Math.floor(Number(params.get("max") ?? 8) || 8)));
    // ?model=sonnet tries the cheaper model (Phase 4 comparison).
    const { model, tokens } = claudeQuestionModel(params.get("model") === "sonnet" ? AI_MODEL_SONNET : AI_MODEL);
    const result = await runQuestions(model, max);
    return { ...result, tokens };
  });
}
