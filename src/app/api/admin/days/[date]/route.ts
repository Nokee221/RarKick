import { deleteDay, requireAdmin, saveDay } from "@/server/admin";
import { handle, readJson } from "@/server/http";

type Ctx = { params: Promise<{ date: string }> };

/** PUT { questionIds: string[8], published?: boolean }: a manual set for a day not yet prepared. */
export async function PUT(request: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    return saveDay((await params).date, await readJson(request));
  });
}

/** DELETE: removes a manual set; the automatic set takes the day. */
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    return deleteDay((await params).date);
  });
}
