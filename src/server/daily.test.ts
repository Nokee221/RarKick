/* eslint-disable @typescript-eslint/no-explicit-any -- a minimal stand-in for the Supabase client. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ repo: null as any, warned: null as any, order: [] as string[], sent: [] as string[] }));
vi.mock("./http", () => ({ repo: () => state.repo }));
vi.mock("./aiVerdicts", () => ({ runVerdicts: async () => (state.order.push(`var, na spisku ${state.repo.snapshots.get("2027-01-02:bs")?.length ?? 0}`), null) }));
vi.mock("./push", () => ({ sendToAdmins: async (m: string) => state.sent.push(m) }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    rpc: async () => ({ data: [], error: null }),
    from: () => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: state.warned && { value: state.warned }, error: null }),
        upsert: async (row: any) => ((state.warned = row.value), { error: null }),
      };
      return q;
    },
  }),
}));

const { runDaily } = await import("./daily");
const { ensureDay } = await import("./game");
const NOW = Date.UTC(2027, 0, 2, 8);
const question = (id: string, n: number): SeedQuestion => ({ id, categoryId: n, category: `Oblast ${n}`, prompt: id, answers: [{ id: `${id}-a`, canonical: "jabuka", editorialTier: 1 }] });

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(state, { repo: new MemoryRepo(Array.from({ length: 8 }, (_, i) => question(`q${i}`, i))), warned: null, order: [], sent: [] });
});

describe("runDaily: the check of the match", () => {
  it("says nothing when all is in order", async () => {
    await ensureDay(state.repo, "2027-01-02");
    expect((await runDaily(NOW)).check).toBeNull();
    expect(state.sent).toEqual([]);
  });

  it("repairs today before VAR judges, and warns once", async () => {
    await ensureDay(state.repo, "2027-01-02");
    state.repo.questions.set("novo", question("novo", 99));
    state.repo.days.get("2027-01-02:bs").questionIds[7] = "novo";
    state.repo.snapshots.set("2027-01-02:bs", state.repo.snapshots.get("2027-01-02:bs").slice(0, 7));

    await runDaily(NOW);
    expect(state.sent).toEqual(["Utakmica 2.1: dopunjen spisak odgovora za pitanje 8."]);
    expect(state.order[0]).toMatch(/na spisku [89]$/);
    expect((await runDaily(NOW)).check).toBeNull();
    expect(state.sent).toHaveLength(1);
  });

  it("warns when today has no match at all, but not every ten minutes", async () => {
    state.repo = new MemoryRepo([question("q0", 0)]);
    await runDaily(NOW);
    await runDaily(NOW);
    expect(state.sent).toEqual(["Utakmica 2.1: utakmica nije izvučena."]);
  });

  it("goes on with the other steps when the check itself fails", async () => {
    await ensureDay(state.repo, "2027-01-02");
    state.repo.readDayForCheck = async () => { throw new Error("down"); };
    const r = await runDaily(NOW);
    expect(r.todayPrepared).toBe(true);
    expect(state.order).toHaveLength(1);
    expect(r.check).toContain("provjera nije uspjela");
  });
});
