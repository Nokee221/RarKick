/* eslint-disable @typescript-eslint/no-explicit-any -- untyped Supabase rows, each is mapped to a typed shape right where it is read. */
import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { addSpend, canSpend, spendFor, verdictsDue, type AiSpend } from "@/domain/aiBudget";
import {
  parseVerdicts,
  VERDICT_SCHEMA,
  VERDICT_SYSTEM_PROMPT,
  verdictMessage,
  type Decision,
  type VerdictGroup,
} from "@/domain/aiVerdict";
import { normalizeAnswer } from "@/domain/normalize";
import { addDays, localDate } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { askJson, HAIKU, SONNET, worstCost, type AskArgs, type AskResult } from "./claude";
import { repo } from "./http";
import { rescoreMatches } from "./rescore";
import { pages } from "./supabaseRepo";

/**
 * Haiku judges everything; Sonnet only what Haiku was unsure about. In a trial
 * on 152 real answers Haiku almost never accepted a wrong one (docs § 11).
 */
const FIRST = { model: HAIKU, texts: 40, maxTokens: 12_000, second: false };
const SECOND = { model: SONNET, texts: 8, maxTokens: 3_000, second: true };
type Pass = typeof FIRST;

/** No new request starts after this, so the daily job stays within its 5 minutes. */
const TIME_LIMIT_MS = 180_000;
/** Row in app_config with today's spending. */
const SPEND_KEY = "ai_spend";

export type Ask = (args: AskArgs) => Promise<AskResult>;

export function claudeAsk(client = new Anthropic()): Ask {
  return (args) => askJson(client, args);
}

export interface VerdictRunResult {
  requests: number;
  decided: Record<Decision["verdict"], number>;
  failed: number;
  /** Texts left for a later run because of the daily limit or time. */
  waiting: number;
  corrected: number;
  spentTodayUsd: number;
}

interface PendingRow {
  question_id: string;
  prompt: string;
  normalized: string;
  sample: string;
  verdict: string | null;
}

/**
 * One pass of the verdict job: unrecognized answers of the last `days` days
 * (today and yesterday by default, at most 7) go to the models, each decision
 * is recorded for everyone, then matches are corrected. Runs about once an
 * hour (null when not due yet) unless `force`. Texts that fail or do not fit
 * the daily limit wait for a later run.
 */
export async function runVerdicts({ ask = claudeAsk(), days = 2, force = false, now = Date.now() }: { ask?: Ask; days?: number; force?: boolean; now?: number } = {}): Promise<VerdictRunResult | null> {
  const db = supabaseAdmin();
  const config = await repo().getConfig();
  const today = localDate(new Date(now), config.timezone);
  const since = addDays(today, -(Math.min(7, Math.max(1, Math.floor(days))) - 1));

  const stored = await rows(db.from("app_config").select("value").eq("key", SPEND_KEY));
  let spend: AiSpend = spendFor(stored[0]?.value, today);
  if (!force && !verdictsDue(spend, now)) return null;
  const save = () => rows(db.from("app_config").upsert({ key: SPEND_KEY, value: spend, updated_at: new Date().toISOString() }));
  spend = { ...spend, lastRun: now };
  await save(); // before any request: if this fails, nothing is spent

  const result: VerdictRunResult = { requests: 0, decided: { alias: 0, new: 0, wrong: 0, unsure: 0 }, failed: 0, waiting: 0, corrected: 0, spentTodayUsd: 0 };
  const started = Date.now();

  const judge = async (pass: Pass, pending: PendingRow[]) => {
    for (const batch of verdictBatches(pending, pass.texts)) {
      const group = await loadGroup(db, batch);
      const args: AskArgs = { model: pass.model, system: VERDICT_SYSTEM_PROMPT, message: verdictMessage(group), schema: VERDICT_SCHEMA, maxTokens: pass.maxTokens };
      const worst = worstCost(args);
      if (Date.now() - started > TIME_LIMIT_MS || !canSpend(spend, worst, pass.second)) {
        result.waiting += batch.length;
        continue;
      }
      let reply: unknown = null;
      let usd = worst; // an error without a status may still be billed
      try {
        const r = await ask(args);
        reply = r.json;
        usd = r.usd;
      } catch (e) {
        if (e instanceof Anthropic.APIError && e.status) usd = 0;
        console.error("verdict model failed", e instanceof Error ? e.message : e);
      }
      result.requests++;
      spend = addSpend(spend, usd, pass.second);
      await save();
      if (reply === null) {
        result.failed += batch.length;
        continue;
      }
      for (const [normalized, decision] of parseVerdicts(reply, group)) {
        result.decided[await record(db, group.questionId, normalized, decision, today, pass.model.id)]++;
      }
    }
  };

  const unrecognized = (): Promise<PendingRow[]> => rows(db.rpc("unrecognized_answers", { p_since: since }));
  await judge(FIRST, (await unrecognized()).filter((r) => r.verdict === null));

  // Most typed first, the order the database returns.
  const unsure = (await unrecognized()).filter((r) => r.verdict === "unsure");
  if (unsure.length) {
    const byFirst = await rows(
      db.from("answer_verdicts").select("question_id, normalized").eq("verdict", "unsure").eq("model", FIRST.model.id)
        .in("question_id", [...new Set(unsure.map((r) => r.question_id))]).order("decided_at", { ascending: false }),
    );
    const open = new Set(byFirst.map((v: any) => `${v.question_id}|${v.normalized}`));
    await judge(SECOND, unsure.filter((r) => open.has(`${r.question_id}|${r.normalized}`)));
  }

  if (result.requests > 0) result.corrected = (await rescoreMatches(db, config, since)).corrected;
  result.spentTodayUsd = Math.round(spend.usd * 10_000) / 10_000;
  return result;
}

/** Groups of at most `size` texts of one question, in the order the texts come. */
export function verdictBatches<T extends { question_id: string }>(pending: T[], size: number): T[][] {
  const open = new Map<string, T[]>();
  const out: T[][] = [];
  for (const r of pending) {
    let batch = open.get(r.question_id);
    if (!batch || batch.length >= size) {
      batch = [];
      open.set(r.question_id, batch);
      out.push(batch);
    }
    batch.push(r);
  }
  return out;
}

/** The question with its current list. Loaded per question: one reply holds at most 1000 rows. */
async function loadGroup(db: ReturnType<typeof supabaseAdmin>, batch: PendingRow[]): Promise<VerdictGroup> {
  const { question_id: questionId, prompt } = batch[0];
  const [answers, aliases] = await Promise.all([
    pages((a, b) => db.from("answers").select("id, canonical").eq("question_id", questionId).eq("active", true).order("canonical").order("id").range(a, b)),
    pages((a, b) => db.from("answer_aliases").select("answer_id, normalized").eq("question_id", questionId).order("id").range(a, b)),
  ]);
  const spellings = new Map<string, string[]>();
  for (const a of aliases) spellings.set(a.answer_id, [...(spellings.get(a.answer_id) ?? []), a.normalized]);
  return {
    questionId,
    prompt,
    answers: answers.map((a: any) => ({ id: a.id, canonical: a.canonical, spellings: [...new Set([normalizeAnswer(a.canonical), ...(spellings.get(a.id) ?? [])])] })),
    texts: batch.map((r) => ({ normalized: r.normalized, sample: r.sample })),
  };
}

async function record(db: ReturnType<typeof supabaseAdmin>, questionId: string, normalized: string, d: Decision, today: string, model: string) {
  let decision = d;
  if (decision.verdict === "new") {
    // Another text in this run may have created the same answer already.
    const existing = await rows(
      db.from("answer_aliases").select("answer_id").eq("question_id", questionId).eq("normalized", normalizeAnswer(decision.canonical)),
    );
    if (existing.length) decision = { verdict: "alias", answerId: existing[0].answer_id };
  }
  await rows(
    db.rpc("record_verdict", {
      p_question_id: questionId,
      p_normalized: normalized,
      p_verdict: decision.verdict,
      p_answer_id: decision.verdict === "alias" ? decision.answerId : null,
      p_canonical: decision.verdict === "new" ? decision.canonical : null,
      p_canonical_normalized: decision.verdict === "new" ? normalizeAnswer(decision.canonical) : null,
      p_tier: decision.verdict === "new" ? decision.tier : null,
      p_decided_by: "ai",
      p_model: model,
      p_from_date: today,
    }),
  );
  return decision.verdict;
}

async function rows(q: PromiseLike<{ data: any; error: { message: string } | null }>): Promise<any> {
  const r = await q;
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
