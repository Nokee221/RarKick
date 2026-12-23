import { describe, expect, it } from "vitest";
import { pages } from "./supabaseRepo";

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
