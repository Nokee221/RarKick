import { requireAdmin, rushAdmin, rushAdminAction } from "@/server/admin";
import { handle, readJson } from "@/server/http";

/** GET: state of "Put do vrha", its testers and the answers waiting for review. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return rushAdmin();
  });
}

/** POST { action: "addTester", email } | { action: "removeTester", userId } | { action: "decide", questionId, normalized, verdict, … } */
export async function POST(request: Request) {
  return handle(async () => {
    await requireAdmin();
    return rushAdminAction(await readJson(request));
  });
}
