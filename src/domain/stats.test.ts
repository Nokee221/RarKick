import { describe, expect, it } from "vitest";
import { buildStats, type StatsInput } from "./stats";

const base: StatsInput = {
  today: "2026-12-18",
  users: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
  clubs: [
    { userId: "a", name: "Alfa" },
    { userId: "b", name: "Beta" },
    { userId: "c", name: "Ceta" },
  ],
  matches: [
    { id: "m1", userId: "a", date: "2026-12-17", finished: true, goalsFor: 2, goalsAgainst: 1 },
    { id: "m2", userId: "a", date: "2026-12-18", finished: true, goalsFor: 0, goalsAgainst: 0 },
    { id: "m3", userId: "b", date: "2026-12-01", finished: true, goalsFor: 0, goalsAgainst: 1 },
  ],
  answers: [
    { matchId: "m1", position: 0, tier: 4, timedOut: false },
    { matchId: "m2", position: 0, tier: 0, timedOut: true },
    { matchId: "m3", position: 0, tier: 2, timedOut: false },
    { matchId: "m1", position: 1, tier: 1, timedOut: false },
  ],
  daySlots: [
    { date: "2026-12-17", position: 0, questionId: "q1" },
    { date: "2026-12-18", position: 0, questionId: "q1" },
    { date: "2026-12-01", position: 0, questionId: "q2" },
    { date: "2026-12-17", position: 1, questionId: "q2" },
  ],
  questions: [
    { id: "q1", prompt: "Prvo", category: "Sport" },
    { id: "q2", prompt: "Drugo", category: "Geografija" },
  ],
  pushUserIds: ["a", "a", "b"],
};

describe("buildStats", () => {
  it("counts the player funnel, activity and returning players", () => {
    const s = buildStats(base);
    expect(s.players).toEqual({ registered: 4, withClub: 3, played: 2, today: 1, active: 1, returning: 1, push: 2 });
  });

  it("lists clubs with results, most recent first", () => {
    const s = buildStats(base);
    expect(s.list.map((p) => p.name)).toEqual(["Alfa", "Beta", "Ceta"]);
    expect(s.list[0]).toMatchObject({ matches: 2, wins: 1, draws: 1, losses: 0, goalsFor: 2, goalsAgainst: 1, playedToday: true, active: true });
    expect(s.list[1]).toMatchObject({ losses: 1, active: false });
    expect(s.list[2]).toMatchObject({ matches: 0, lastPlayed: null });
  });

  it("shares answers out by tier and per category", () => {
    const s = buildStats(base);
    expect(s.answers).toEqual({ total: 4, correctPct: 75, timedOutPct: 25, tiers: [1, 1, 1, 0, 1] });
    expect(s.categories).toEqual([
      { name: "Sport", answers: 2, correctPct: 50 },
      { name: "Geografija", answers: 2, correctPct: 100 },
    ]);
  });

  it("charts matches per day from the first match, at most 14 days", () => {
    const s = buildStats(base);
    expect(s.perDay).toHaveLength(14);
    expect(s.perDay.at(-1)).toEqual({ date: "2026-12-18", matches: 1 });
    expect(buildStats({ ...base, matches: [] }).perDay).toEqual([]);
  });

  it("ranks questions only once they have enough answers", () => {
    expect(buildStats(base).hardest).toEqual([]);
    const many = Array.from({ length: 5 }, (_, i) => ({ matchId: "m1", position: 0, tier: i === 0 ? 0 : 3, timedOut: false }));
    expect(buildStats({ ...base, answers: many }).hardest).toEqual([{ prompt: "Prvo", category: "Sport", answers: 5, correctPct: 80 }]);
  });
});
