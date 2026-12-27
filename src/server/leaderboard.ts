/** Leaderboard views: monthly season, all time and the prize competition. */

import { localDate, monthRange } from "@/domain/time";
import type { GameRepo, LeaderboardRow } from "./repo";

export type Period = "month" | "all" | "competition";

export const TOP = 50;
/** Rows shown above and below the player when they are outside the top. */
const AROUND = 2;

export interface LeaderboardView {
  period: Period;
  /** First day that counts, null for all time. */
  from: string | null;
  to: string | null;
  top: LeaderboardRow[];
  /** The player's own row, null if they have no finished match in the period. */
  me: LeaderboardRow | null;
  /** The player with neighbours, only when they are outside the top. */
  around: LeaderboardRow[];
  totalClubs: number;
}

export async function getLeaderboard(repo: GameRepo, userId: string | null, asked: Period, now: number): Promise<LeaderboardView> {
  const config = await repo.getConfig();
  const competition = asked === "competition" ? config.competition : null;
  // Asked for a competition that is no longer set: the month is the closest thing.
  const period = asked === "competition" && !competition ? "month" : asked;
  const range = competition ?? (period === "month" ? monthRange(localDate(new Date(now), config.timezone)) : null);
  const mine = userId ? await repo.getMatch(userId, localDate(new Date(now), config.timezone)) : null;
  const page = await repo.leaderboardPage(range?.from ?? null, range?.to ?? null, userId, TOP, AROUND, competition?.excluded, mine?.finishedAt ?? 0);
  return { period, from: range?.from ?? null, to: range?.to ?? null, top: page.top, me: page.me, around: page.around, totalClubs: page.total };
}

export function parsePeriod(value: string | null): Period {
  return value === "all" || value === "competition" ? value : "month";
}
