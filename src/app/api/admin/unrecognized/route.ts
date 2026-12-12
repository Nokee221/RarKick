import { decide, listUnrecognized, requireAdmin } from "@/server/admin";
import { handle, readJson } from "@/server/http";

/** GET: unrecognized answers of the last 7 days without a final verdict. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return listUnrecognized();
  });
}

/** POST { questionId, normalized, verdict: alias|new|wrong, answerId?, canonical?, tier? } */
export async function POST(request: Request) {
  return handle(async () => {
    await requireAdmin();
    return decide(await readJson(request));
  });
}
