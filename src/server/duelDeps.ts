import "server-only";

import { after } from "next/server";
import { duelOpenFor } from "@/domain/duel";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { DuelDeps } from "./duel";
import { MemoryDuelStore, SupabaseDuelStore } from "./duelStore";
import { GameError } from "./game";
import { requireUser } from "./http";
import type { Club } from "./repo";
import { SupabaseRepo } from "./supabaseRepo";

/**
 * Local development plays El Clasico without writing to the database (it is the
 * production one): two made-up players on /dev-klasiko, duels in memory.
 */
const DEV = process.env.NODE_ENV === "development";
const DEV_CLUBS: [Club, Club] = [
  { userId: "dev-1", name: "FK Proba", displayName: "Prvi igrač", crestId: 105, crestColor: 5 },
  { userId: "dev-2", name: "NK Sloga", displayName: "Drugi igrač", crestId: 112, crestColor: 0 },
];

class DevRepo extends SupabaseRepo {
  async getClub(userId: string) {
    return DEV_CLUBS.find((c) => c.userId === userId) ?? null;
  }
}

const LIVE = { random: Math.random, clock: Date.now, later: (work: () => Promise<unknown>) => after(work) };

/** One per server process: both pages ask every second, so the settings are kept for a minute. */
let live: DuelDeps | null = null;

function devDeps(): DuelDeps {
  // On globalThis, so a code change does not end the duel being tested.
  const g = globalThis as { duelDevStore?: MemoryDuelStore };
  g.duelDevStore ??= new MemoryDuelStore();
  return { repo: new DevRepo(supabaseAdmin()), store: g.duelDevStore, ...LIVE };
}

/** The signed-in player, if the mode is open to them; to everybody else it does not exist. */
export async function duelPlayer(devPlayer: unknown): Promise<{ deps: DuelDeps; userId: string }> {
  if (DEV) return { deps: devDeps(), userId: DEV_CLUBS[devPlayer === 2 ? 1 : 0].userId };
  const userId = await requireUser();
  live ??= { repo: new SupabaseRepo(supabaseAdmin()), store: new SupabaseDuelStore(supabaseAdmin()), ...LIVE };
  const config = await live.repo.getConfig();
  if (!duelOpenFor(config.duel, config.rush.testers, userId)) throw new GameError("not_found", 404);
  return { deps: live, userId };
}
