import { describe, expect, it } from "vitest";
import { Shared, pages } from "./supabaseRepo";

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
