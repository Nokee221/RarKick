/** "Moj klub": this month's numbers and the trophy cabinet. */

import { trophies, type FinalPlace, type Trophy } from "@/domain/trophies";
import { matchOutcome } from "@/domain/match";
import { localDate, monthRange } from "@/domain/time";
import type { GameRepo } from "./repo";

export interface ClubView {
  month: { rank: number | null; wins: number; goalsFor: number; goalsAgainst: number };
  trophies: Trophy[];
}

export async function getClubView(repo: GameRepo, userId: string, now: number): Promise<ClubView> {
  const config = await repo.getConfig();
  const today = localDate(new Date(now), config.timezone);
  const month = monthRange(today);
  const matches = await repo.listFinishedMatches(userId, "2026-01-01", today);
  const tiers = await repo.listTiers(matches.map((m) => m.id));

  // Tables that are closed and that the player is in. The competition is a month, without the excluded players.
  const spans = new Map<string, { span: FinalPlace["span"]; from: string; to: string }>();
  for (const m of matches) {
    const r = monthRange(m.date);
    if (r.to < today) spans.set(r.from, { span: "month", ...r });
    const year = m.date.slice(0, 4);
    if (year < today.slice(0, 4)) spans.set(year, { span: "year", from: `${year}-01-01`, to: `${year}-12-31` });
  }
  const c = config.competition;
  const finishedAt = Math.max(0, ...matches.map((m) => m.finishedAt ?? 0));
  const place = async (from: string, to: string) =>
    (await repo.leaderboardPage(from, to, userId, 1, 0, c && c.from === from && c.to === to ? c.excluded : undefined, to < today ? 0 : finishedAt)).me?.rank ?? null;
  const [rank, ...ranks] = await Promise.all([place(month.from, month.to), ...[...spans.values()].map((s) => place(s.from, s.to))]);
  const places = [...spans.values()].flatMap((s, i) => (ranks[i] === null ? [] : [{ span: s.span, endedOn: s.to, rank: ranks[i] }]));

  const current = matches.filter((m) => m.date >= month.from);
  return {
    month: {
      rank,
      wins: current.filter((m) => matchOutcome(m).outcome === "win").length,
      goalsFor: current.reduce((n, m) => n + m.goalsFor, 0),
      goalsAgainst: current.reduce((n, m) => n + m.goalsAgainst, 0),
    },
    trophies: trophies(matches.map((m) => ({ ...m, tiers: tiers.get(m.id) ?? [] })), places, today),
  };
}
