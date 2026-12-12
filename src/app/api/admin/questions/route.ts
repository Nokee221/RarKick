import { createQuestion, listQuestions, requireAdmin } from "@/server/admin";
import { handle, readJson } from "@/server/http";

/** GET /api/admin/questions?status=&q= */
export async function GET(request: Request) {
  return handle(async () => {
    await requireAdmin();
    const params = new URL(request.url).searchParams;
    return listQuestions(params.get("status"), params.get("q"));
  });
}

/** POST /api/admin/questions { categoryId, prompt, shortLabel, answers: [{ canonical, tier, aliases }] } */
export async function POST(request: Request) {
  return handle(async () => {
    await requireAdmin();
    return createQuestion(await readJson(request));
  });
}
