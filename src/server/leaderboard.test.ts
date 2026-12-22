import { beforeEach, describe, expect, it } from "vitest";
import { getLeaderboard } from "./leaderboard";
import { MemoryRepo } from "./memoryRepo";
import type { AnswerRow } from "./repo";

const NOW = Date.parse("2026-12-20T12:00:00Z");
let repo: MemoryRepo;

function club(userId: string, name: string) {
  repo.clubs.set(userId, { userId, name, displayName: name.slice(3), crestId: null, crestColor: 0 });
}

function finished(userId: string, date: string, gf: number, ga: number, answerMs = 10_000) {
  const id = `${userId}:${date}`;
  repo.matches.set(id, {
    id, userId, date, locale: "bs", status: "finished", currentPosition: 8, ballPos: 0, goalsFor: gf, goalsAgainst: ga, questionStartedAt: null,
  });
  const answer: AnswerRow = {
    position: 0, rawInput: "", normalized: "", answerId: null, tier: 0, delta: -2, ballAfter: 0, goal: null, timedOut: false, answerMs,
  };
  repo.answers.set(id, [answer]);
}

beforeEach(() => {
  repo = new MemoryRepo();
});

describe("leaderboard", () => {
  it("ranks by points, goal difference, goals for, wins, then speed; full ties share a rank", async () => {
    club("a", "FK Alfa");
    club("b", "FK Beta");
    club("c", "FK Gama");
    club("d", "FK Delta");
    finished("a", "2026-12-01", 2, 0, 9_000);
    finished("b", "2026-12-01", 2, 0, 5_000); // same as Alfa but faster
    finished("c", "2026-12-01", 2, 0, 9_000); // identical to Alfa
    finished("d", "2026-12-01", 1, 1);

    const view = await getLeaderboard(repo, "c", "month", NOW);
    expect(view.top.map((r) => [r.rank, r.clubName])).toEqual([
      [1, "FK Beta"],
      [2, "FK Alfa"],
      [2, "FK Gama"],
      [4, "FK Delta"],
    ]);
    expect(view.me).toMatchObject({ clubName: "FK Gama", rank: 2, points: 3 });
    expect(view.around).toEqual([]);
  });

  it("counts only this month for the season and everything for all time", async () => {
    club("a", "FK Alfa");
    finished("a", "2026-11-30", 3, 0);
    finished("a", "2026-12-02", 0, 1);

    expect((await getLeaderboard(repo, "a", "month", NOW)).me).toMatchObject({ played: 1, points: 0 });
    expect((await getLeaderboard(repo, "a", "all", NOW)).me).toMatchObject({ played: 2, points: 3 });
  });

  it("shows the player with neighbours when they are outside the top 50", async () => {
    for (let i = 0; i < 60; i++) {
      club(`u${i}`, `FK Klub ${String(i).padStart(2, "0")}`);
      finished(`u${i}`, "2026-12-01", 60 - i, 0);
    }
    const view = await getLeaderboard(repo, "u55", "month", NOW);
    expect(view.top).toHaveLength(50);
    expect(view.me?.rank).toBe(56);
    expect(view.around.map((r) => r.rank)).toEqual([54, 55, 56, 57, 58]);
    expect(view.totalClubs).toBe(60);
  });

  it("has no own row for a player without finished matches", async () => {
    club("a", "FK Alfa");
    const view = await getLeaderboard(repo, "a", "month", NOW);
    expect(view.me).toBeNull();
    expect(view.top).toEqual([]);
  });

  it("counts only the competition days and ranks as if excluded players were not there", async () => {
    repo.config.competition = { name: "Takmičenje", from: "2026-12-10", to: "2026-12-20", excluded: ["admin"] };
    club("admin", "FK Admin");
    club("a", "FK Alfa");
    club("b", "FK Beta");
    club("c", "FK Gama");
    finished("admin", "2026-12-10", 9, 0);
    finished("a", "2026-12-10", 2, 0);
    finished("b", "2026-12-20", 2, 0);
    finished("c", "2026-12-12", 1, 0);
    finished("c", "2026-12-09", 9, 0); // the day before
    finished("c", "2026-12-21", 9, 0); // the day after

    const view = await getLeaderboard(repo, "c", "competition", NOW);
    expect(view.top.map((r) => [r.rank, r.clubName, r.played])).toEqual([
      [1, "FK Alfa", 1],
      [1, "FK Beta", 1],
      [3, "FK Gama", 1],
    ]);
    expect(view).toMatchObject({ from: "2026-12-10", to: "2026-12-20", totalClubs: 3, me: { rank: 3 } });
    expect((await getLeaderboard(repo, "admin", "competition", NOW)).me).toBeNull();
    expect((await getLeaderboard(repo, "admin", "month", NOW)).me).toMatchObject({ rank: 2 });
  });

  it("falls back to the month when no competition is set", async () => {
    expect(await getLeaderboard(repo, null, "competition", NOW)).toMatchObject({ period: "month", from: "2026-12-01" });
  });
});
