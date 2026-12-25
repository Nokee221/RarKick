import { describe, expect, it } from "vitest";
import type { Tier } from "./config";
import { addDays } from "./time";
import { trophies, type PlayedMatch, type TrophyId } from "./trophies";

const match = (date: string, goalsFor = 1, goalsAgainst = 0, tiers: Tier[] = [1, 1, 0, 2, 1, 1, 0, 1]): PlayedMatch => ({ date, goalsFor, goalsAgainst, tiers });
const days = (from: string, n: number, gf = 1, ga = 0) => Array.from({ length: n }, (_, i) => match(addDays(from, i), gf, ga));
const get = (list: ReturnType<typeof trophies>, id: TrophyId) => list.find((t) => t.id === id)!;

describe("trophies", () => {
  it("starts with everything locked", () => {
    const t = trophies([], [], "2027-01-01");
    expect(t).toHaveLength(9);
    expect(t.every((x) => x.wonOn === null)).toBe(true);
    expect(get(t, "bez-greske").progress).toEqual({ now: 0, goal: 8 });
  });

  it("counts days in a row over a change of month and starts again after a missed day", () => {
    const played = [...days("2027-01-29", 5), match("2027-02-04")];
    const t = trophies(played, [], "2027-02-04");
    expect(get(t, "niz5")).toMatchObject({ wonOn: "2027-02-02", progress: { now: 5, goal: 5 } });
    expect(get(t, "niz20")).toMatchObject({ wonOn: null, progress: { now: 1, goal: 20 } });
  });

  it("keeps the run until the end of the next day", () => {
    const played = days("2027-01-01", 3);
    expect(get(trophies(played, [], "2027-01-04"), "niz5").progress?.now).toBe(3);
    expect(get(trophies(played, [], "2027-01-05"), "niz5").progress?.now).toBe(0);
  });

  it("counts wins only", () => {
    const t = trophies([...days("2027-01-01", 9), ...days("2027-01-10", 3, 1, 1), match("2027-01-13")], [], "2027-01-13");
    expect(get(t, "pobjede10").wonOn).toBe("2027-01-13");
    expect(get(t, "kralj").progress).toEqual({ now: 10, goal: 30 });
  });

  it("sees a very rare answer and a match without a mistake", () => {
    const t = trophies([match("2027-01-01", 0, 0, [4, 0, 0, 0, 0, 0, 0, 0]), match("2027-01-02", 0, 0, [1, 1, 1, 1, 1, 1, 1, 1])], [], "2027-01-02");
    expect(get(t, "rijedak").wonOn).toBe("2027-01-01");
    expect(get(t, "bez-greske").wonOn).toBe("2027-01-02");
  });

  it("gives cups only for closed tables", () => {
    const t = trophies([], [{ span: "month", endedOn: "2027-01-31", rank: 2 }, { span: "month", endedOn: "2027-02-28", rank: 1 }], "2027-03-05");
    expect(get(t, "top3").wonOn).toBe("2027-02-01");
    expect(get(t, "mjesec").wonOn).toBe("2027-03-01");
    expect(get(t, "sezona").wonOn).toBeNull();
  });
});
