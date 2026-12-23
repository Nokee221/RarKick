import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentUserId } from "@/lib/supabase/session";
import { repo, requireUser } from "./http";
import type { Club, GameRepo } from "./repo";
import type { RushDeps } from "./rush";
import { MemoryRushStore, SupabaseRushStore, type RushRun } from "./rushStore";
import { SupabaseRepo } from "./supabaseRepo";

/**
 * Local development plays Zidare without writing to the database: it is the
 * production one. Questions are read from it, runs live in memory, and the
 * mode is open for a made-up player (page /dev-zidare).
 */
const DEV = process.env.NODE_ENV === "development";
export const DEV_PLAYER: Club = { userId: "dev-igrac", name: "FK Proba", displayName: "Probni igrač", crestId: 105, crestColor: 4 };

const RIVALS: Array<[name: string, player: string, wins: number, goals: number]> = [
  ["FK Malter", "Haris B.", 9, 31],
  ["NK Cigla", "Lejla M.", 6, 19],
  ["FK Skela", "Ivana K.", 4, 14],
  ["FK Mistrija", "Amar H.", 2, 7],
];

class DevRepo extends SupabaseRepo {
  async getConfig() {
    const config = await super.getConfig();
    return { ...config, rush: { open: true, runsPerDay: 50 } };
  }
  async getClub(userId: string) {
    return userId === DEV_PLAYER.userId ? DEV_PLAYER : super.getClub(userId);
  }
}

function devStore(): MemoryRushStore {
  // On globalThis, so a code change does not end the run being tested.
  const g = globalThis as { rushDevStore?: MemoryRushStore };
  if (!g.rushDevStore) {
    const rivals = new Map(RIVALS.map(([name, displayName], i) => [`rival-${i}`, { userId: `rival-${i}`, name, displayName, crestId: 110 + i, crestColor: i }]));
    g.rushDevStore = new MemoryRushStore((id) => rivals.get(id) ?? DEV_PLAYER);
    g.rushDevStore.runs = RIVALS.map(([, , wins, goals], i) => ({ id: `r${i}`, userId: `rival-${i}`, date: "2027-01-15", attempt: 1, status: "finished", rev: 0, wins, draws: 1, goalsFor: goals, goalsAgainst: 6, answers: wins * 5, answerMs: wins * 50_000, used: [], match: {} as RushRun["match"] }));
  }
  return g.rushDevStore;
}

export function rushDeps(): RushDeps & { repo: GameRepo } {
  return DEV ? { repo: new DevRepo(supabaseAdmin()), store: devStore() } : { repo: repo(), store: new SupabaseRushStore(supabaseAdmin()) };
}

export async function rushUser(): Promise<string> {
  if (DEV) return (await currentUserId()) ?? DEV_PLAYER.userId;
  return requireUser();
}
