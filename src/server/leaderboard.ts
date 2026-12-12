/** Leaderboard views: monthly season and all time. */

import { localDate, monthRange } from "@/domain/time";
import type { GameRepo, LeaderboardRow } from "./repo";

export type Period = "month" | "all";

export const TOP = 50;
/** Rows shown above and below the player when they are outside the top. */
const AROUND = 2;

export interface LeaderboardView {
  period: Period;
  /** First day of the season month, null for all time. */
  from: string | null;
  to: string | null;
  top: LeaderboardRow[];
  /** The player's own row, null if they have no finished match in the period. */
  me: LeaderboardRow | null;
  /** The player with neighbours, only when they are outside the top. */
  around: LeaderboardRow[];
  totalClubs: number;
}

export async function getLeaderboard(repo: GameRepo, userId: string | null, period: Period, now: number): Promise<LeaderboardView> {
  const config = await repo.getConfig();
  const range = period === "month" ? monthRange(localDate(new Date(now), config.timezone)) : null;
  const rows = await repo.leaderboard(range?.from ?? null, range?.to ?? null);

  const index = userId ? rows.findIndex((r) => r.userId === userId) : -1;
  const me = index >= 0 ? rows[index] : null;
  const around = index >= TOP ? rows.slice(Math.max(TOP, index - AROUND), index + AROUND + 1) : [];

  return { period, from: range?.from ?? null, to: range?.to ?? null, top: rows.slice(0, TOP), me, around, totalClubs: rows.length };
}

export function parsePeriod(value: string | null): Period {
  return value === "all" ? "all" : "month";
}
