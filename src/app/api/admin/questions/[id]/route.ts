import { getQuestion, requireAdmin, updateQuestion } from "@/server/admin";
import { handle, readJson } from "@/server/http";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    return getQuestion((await params).id);
  });
}

/** PATCH { prompt?, shortLabel?, categoryId?, status? } */
export async function PATCH(request: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    return updateQuestion((await params).id, await readJson(request));
  });
}
