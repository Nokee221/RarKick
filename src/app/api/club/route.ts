import { createClub, updateClub } from "@/server/game";
import { handle, readJson, repo, requireUser } from "@/server/http";
import { getClubView } from "@/server/trophies";

/** "Moj klub": this month's numbers and the trophy cabinet. */
export async function GET() {
  return handle(async () => getClubView(repo(), await requireUser(), Date.now()));
}

export async function POST(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const { name, displayName, crestId, crestColor } = await readJson(request);
    return createClub(repo(), userId, { name, displayName, crestId, crestColor });
  });
}

/** "Uredi klub". */
export async function PUT(request: Request) {
  return handle(async () => {
    const userId = await requireUser();
    const { name, displayName, crestId, crestColor } = await readJson(request);
    return updateClub(repo(), userId, { name, displayName, crestId, crestColor });
  });
}
