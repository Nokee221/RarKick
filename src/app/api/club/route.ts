import { createClub } from "@/server/game";
import { handle, readJson, repo, requireUser } from "@/server/http";

export async function POST(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const body = await readJson(request);
    return createClub(repo(), userId, {
      name: body.name,
      displayName: body.displayName,
      crestId: body.crestId,
      crestColor: body.crestColor,
    });
  });
}
