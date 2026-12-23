import { handle } from "@/server/http";
import { rushHome } from "@/server/rush";
import { rushDeps, rushUser } from "@/server/rushDeps";

/** The Put do vrha screen: runs left today, the record and the player's best. */
export async function GET() {
  return handle(async () => rushHome(rushDeps(), await rushUser(), Date.now()));
}
