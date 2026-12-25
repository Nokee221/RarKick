import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentUserId } from "@/lib/supabase/session";
import { repo, requireUser } from "./http";
import { PROBA } from "./proba";
import type { Club, GameRepo } from "./repo";
import { WINS_PER_LEAGUE, league } from "@/domain/rush";
import type { RushDeps } from "./rush";
import { MemoryRushStore, SupabaseRushStore, type RushRun } from "./rushStore";
import { SupabaseRepo } from "./supabaseRepo";

/**
 * Local development plays Put do vrha without writing to the database: it is the
 * production one. Questions are read from it, runs live in memory, and the
 * mode is open for a made-up player (page /dev-put).
 */
const DEV = process.env.NODE_ENV === "development";
export const DEV_PLAYER: Club = { userId: "dev-igrac", name: "FK Proba", displayName: "Probni igrač", crestId: 105, crestColor: 4 };

const RIVALS: Array<[name: string, player: string, wins: number, goals: number]> = [
  ["FK Gornje Selo", "Haris B.", 9, 31],
  ["NK Sloga", "Lejla M.", 6, 19],
  ["FK Omladinac", "Ivana K.", 4, 14],
  ["FK Potok", "Amar H.", 2, 7],
];

class DevRepo extends SupabaseRepo {
  async getConfig() {
    const config = await super.getConfig();
    return { ...config, rush: { open: true, runsPerDay: 50, testers: [] } };
  }
  async getClub(userId: string) {
    return userId === DEV_PLAYER.userId ? DEV_PLAYER : super.getClub(userId);
  }
}

/** /dev-put?liga=7 starts the next runs in that league, to see its ground without winning the way up. */
class DevStore extends MemoryRushStore {
  startLeague = 1;
  async createRun(run: RushRun) {
    const wins = (this.startLeague - 1) * WINS_PER_LEAGUE;
    if (wins) run = { ...run, wins, match: { ...run.match, no: wins + 1, state: { ...run.match.state, goalsAgainst: league(wins + 1).lead } } };
    return super.createRun(run);
  }
}

export function setDevLeague(n: number): void {
  if (DEV) devStore().startLeague = Number.isInteger(n) && n > 0 && n < 100 ? n : 1;
}

function devStore(): DevStore {
  // On globalThis, so a code change does not end the run being tested.
  const g = globalThis as { rushDevStore?: DevStore };
  if (!g.rushDevStore) {
    const rivals = new Map(RIVALS.map(([name, displayName], i) => [`rival-${i}`, { userId: `rival-${i}`, name, displayName, crestId: 110 + i, crestColor: i }]));
    g.rushDevStore = new DevStore((id) => rivals.get(id) ?? DEV_PLAYER);
    g.rushDevStore.runs = RIVALS.map(([, , wins, goals], i) => ({ id: `r${i}`, userId: `rival-${i}`, date: "2027-01-15", attempt: 1, status: "finished", rev: 0, wins, goalsFor: goals, goalsAgainst: 6, answers: wins * 8, answerMs: wins * 80_000, used: [], match: {} as RushRun["match"] }));
  }
  return g.rushDevStore;
}

export function rushDeps(): RushDeps & { repo: GameRepo } {
  if (PROBA) return { repo: repo(), store: devStore() };
  return DEV ? { repo: new DevRepo(supabaseAdmin()), store: devStore() } : { repo: repo(), store: new SupabaseRushStore(supabaseAdmin()) };
}

export async function rushUser(): Promise<string> {
  if (DEV) return (await currentUserId()) ?? DEV_PLAYER.userId;
  return requireUser();
}
