import { requireAdmin, updateAnswer } from "@/server/admin";
import { handle, readJson } from "@/server/http";

/** PATCH { canonical?, tier?, aliases?, active? } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireAdmin();
    return updateAnswer((await params).id, await readJson(request));
  });
}
