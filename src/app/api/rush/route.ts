import { handle } from "@/server/http";
import { rushHome } from "@/server/rush";
import { rushDeps, rushUser } from "@/server/rushDeps";

/** The Zidare screen: runs left today, the open run and the record table. */
export async function GET() {
  return handle(async () => rushHome(rushDeps(), await rushUser(), Date.now()));
}
