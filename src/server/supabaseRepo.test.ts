import { describe, expect, it } from "vitest";
import { rankWithout, type LeaderboardRow } from "./repo";
import { Shared, Standings, pages } from "./supabaseRepo";

describe("pages", () => {
  it("reads past the 1000 rows one reply can hold", async () => {
    const rows = Array.from({ length: 2300 }, (_, i) => i);
    const asked: number[] = [];
    const got = await pages(async (from, to) => (asked.push(from), { data: rows.slice(from, to + 1), error: null }));
    expect(got).toEqual(rows);
    expect(asked).toEqual([0, 1000, 2000]);
  });

  it("reports a failed page", async () => {
    await expect(pages(async () => ({ data: null, error: { message: "down" } }))).rejects.toThrow("down");
  });
});

describe("Shared", () => {
  it("reads once for everybody until the time is up", async () => {
    const s = new Shared();
    let n = 0;
    const read = async () => ++n;
    expect(await Promise.all([s.get("a", 100, read, undefined, 0), s.get("a", 100, read, undefined, 50)])).toEqual([1, 1]);
    expect(await s.get("a", 100, read, undefined, 100)).toBe(2);
    expect(await s.get("b", 100, read, undefined, 100)).toBe(3);
  });

  it("does not keep a failed read or a value that is not final", async () => {
    const s = new Shared();
    await expect(s.get("a", 100, () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await s.get("a", 100, async () => 1, (v) => v > 1)).toBe(1);
    expect(await s.get("a", 100, async () => 2, (v) => v > 1)).toBe(2);
    expect(await s.get("a", 100, async () => 3)).toBe(2);
  });

  it("never grows past its size", async () => {
    const s = new Shared(2);
    let n = 0;
    for (const k of ["a", "b", "c", "a"]) await s.get(k, 1e6, async () => ++n);
    expect(n).toBe(4);
  });
});

describe("Standings", () => {
  const setup = () => {
    const t = { now: 1_000_000, reads: 0 };
    const s = new Standings(() => t.now, async (ms) => {
      await null;
      t.now += ms;
    });
    // Each read gives a table with its own number.
    const read = async () => [{ rank: ++t.reads } as LeaderboardRow];
    const ask = async (after = 0) => (await s.get("m", after, read))[0].rank;
    return { t, s, ask };
  };

  it("reads the table once for everybody who opens the game", async () => {
    const { t, ask } = setup();
    expect(await Promise.all([ask(), ask(), ask()])).toEqual([1, 1, 1]);
    t.now += Standings.KEEP_MS - 1;
    expect(await ask()).toBe(1);
    t.now += 1;
    expect(await ask()).toBe(2);
  });

  it("never shows a player a table from before the end of their match", async () => {
    const { t, ask } = setup();
    await ask();
    t.now += 10_000;
    expect(await ask(t.now - 100)).toBe(2);
    expect(await ask()).toBe(2);
  });

  it("lets players who finish together wait for one read", async () => {
    const { t, ask } = setup();
    await ask();
    t.now += 500;
    expect(await Promise.all([ask(t.now), ask(t.now), ask(t.now)])).toEqual([2, 2, 2]);
    expect(t.reads).toBe(2);
  });

  it("does not keep a failed read", async () => {
    const { s, ask } = setup();
    await expect(s.get("m", 0, () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await ask()).toBe(1);
  });
});

describe("rankWithout", () => {
  it("ranks the others as if the skipped were not there and keeps shared ranks", () => {
    const rows = [["x", 1], ["a", 2], ["b", 2], ["c", 4]].map(([userId, rank]) => ({ userId, rank }) as LeaderboardRow);
    expect(rankWithout(rows, ["x"]).map((r) => [r.userId, r.rank])).toEqual([["a", 1], ["b", 1], ["c", 3]]);
    expect(rankWithout(rows, [])).toBe(rows);
  });
});
