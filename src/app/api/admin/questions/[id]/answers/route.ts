import { addAnswer, requireAdmin } from "@/server/admin";
import { handle, readJson } from "@/server/http";

/** POST { canonical, tier, aliases } */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireAdmin();
    return addAnswer((await params).id, await readJson(request));
  });
}
