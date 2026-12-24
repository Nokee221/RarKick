/* eslint-disable @typescript-eslint/no-explicit-any -- a minimal stand-in for the Supabase client. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT_USD } from "@/domain/aiBudget";
import { HAIKU, SONNET, type AskArgs } from "./claude";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ spend: null as any, texts: [] as any[], verdicts: new Map<string, any>(), saveFails: false }));

vi.mock("./http", async () => ({ repo: () => ({ getConfig: async () => (await import("@/domain/config")).DEFAULT_CONFIG }) }));
vi.mock("./rescore", () => ({ rescoreMatches: vi.fn(async () => ({ corrected: 1, skipped: 0 })) }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const eq: Record<string, any> = {};
      const q: any = {
        select: () => q, in: () => q, order: () => q, range: () => q,
        eq: (k: string, v: any) => ((eq[k] = v), q),
        upsert: (row: any) => {
          if (!state.saveFails) state.spend = row.value;
          return Promise.resolve({ data: null, error: state.saveFails ? { message: "down" } : null });
        },
        then: (done: any) => {
          let data: any[] = [];
          if (table === "app_config") data = state.spend ? [{ value: state.spend }] : [];
          if (table === "answers") data = [{ id: "a1", canonical: "Hrast" }];
          if (table === "answer_verdicts") data = [...state.verdicts.values()].filter((v) => v.verdict === eq.verdict && v.model === eq.model);
          return Promise.resolve({ data, error: null }).then(done);
        },
      };
      return q;
    },
    rpc: async (name: string, p: any) => {
      if (name === "record_verdict") {
        state.verdicts.set(p.p_normalized, { question_id: p.p_question_id, normalized: p.p_normalized, verdict: p.p_verdict, model: p.p_model });
        return { data: null, error: null };
      }
      const data = state.texts
        .map((t) => ({ question_id: "q1", prompt: "Navedi drvo", normalized: t, sample: t, verdict: state.verdicts.get(t)?.verdict ?? null }))
        .filter((r) => r.verdict === null || r.verdict === "unsure");
      return { data, error: null };
    },
  }),
}));

const { runVerdicts } = await import("./aiVerdicts");
const NOW = Date.UTC(2027, 0, 2, 12);
/** Texts of the request, each given the verdict `v`. */
const reply = (a: AskArgs, v: string) => ({
  verdicts: [...a.message.split("<player_texts>")[1].matchAll(/"(.+)"/g)].map((m) => ({ text: m[1], verdict: v, answer: null, canonical: null, tier: null })),
});

beforeEach(() => {
  state.spend = null;
  state.texts = ["auto", "nejasno"];
  state.verdicts.clear();
  state.saveFails = false;
});

describe("runVerdicts", () => {
  it("asks Sonnet only about what Haiku was unsure of, and only once", async () => {
    const asked: Array<[string, string[]]> = [];
    const ask = async (a: AskArgs) => {
      const r = reply(a, "wrong");
      asked.push([a.model.id, r.verdicts.map((x) => x.text)]);
      for (const x of r.verdicts) if (x.text === "nejasno") x.verdict = "unsure";
      return { json: r, usd: 0.001 };
    };
    const first = await runVerdicts({ ask, now: NOW });
    expect(asked).toEqual([[HAIKU.id, ["auto", "nejasno"]], [SONNET.id, ["nejasno"]]]);
    expect(first).toMatchObject({ requests: 2, corrected: 1, spentTodayUsd: 0.002 });

    expect(await runVerdicts({ ask, now: NOW + 10 * 60_000 })).toBeNull();
    expect(await runVerdicts({ ask, now: NOW + 60 * 60_000 })).toMatchObject({ requests: 0 });
    expect(asked).toHaveLength(2);
  });

  it("never passes the daily limit, whatever the number of texts", async () => {
    state.texts = Array.from({ length: 5000 }, (_, i) => `tekst ${i}`);
    let total = 0;
    const ask = async (a: AskArgs) => {
      const usd = (a.maxTokens * a.model.output) / 1e6; // every reply as long as allowed
      total += usd;
      return { json: reply(a, "unsure"), usd };
    };
    for (let h = 0; h < 10; h++) await runVerdicts({ ask, now: NOW + h * 3_600_000 });
    expect(total).toBeGreaterThan(0.1);
    expect(total).toBeLessThanOrEqual(DAILY_LIMIT_USD);
    expect(state.spend.usd).toBeCloseTo(total, 6);
    // A new day has its own limit.
    expect((await runVerdicts({ ask, now: NOW + 24 * 3_600_000 }))!.requests).toBeGreaterThan(0);
  });

  it("spends nothing when the spending cannot be saved", async () => {
    state.saveFails = true;
    const ask = vi.fn();
    await expect(runVerdicts({ ask, now: NOW })).rejects.toThrow("down");
    expect(ask).not.toHaveBeenCalled();
  });

  it("keeps the texts of a failed request for later and counts its highest cost", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await runVerdicts({ ask: async () => Promise.reject(new Error("timeout")), now: NOW });
    expect(r).toMatchObject({ failed: 2 });
    expect(state.verdicts.size).toBe(0);
    expect(state.spend.usd).toBeGreaterThan(0.005);
  });
});
