/* eslint-disable @typescript-eslint/no-explicit-any -- untyped Supabase rows, each is mapped to a typed shape right where it is read. */
import "server-only";

import Anthropic from "@anthropic-ai/sdk";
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
import { repo } from "./http";
import { rescoreMatches } from "./rescore";

export const VERDICT_MODEL = "claude-opus-5-5";
/** Per run, so one run stays short and cheap; the rest waits for the next run. */
const MAX_QUESTIONS = 10;
const MAX_TEXTS = 40;

/** Asks the model about one question's texts and returns its raw JSON reply. */
export type VerdictModel = (group: VerdictGroup) => Promise<unknown>;

export function claudeVerdictModel(client = new Anthropic()): VerdictModel {
  return async (group) => {
    const response = await client.beta.messages.create({
      model: VERDICT_MODEL,
      max_tokens: 16000,
      // On a refusal the API retries the same request on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: VERDICT_SCHEMA as any } },
      system: VERDICT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: verdictMessage(group) }],
    });
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return null;
    try {
      return JSON.parse(text.text);
    } catch {
      return null;
    }
  };
}

export interface VerdictRunResult {
  questions: number;
  decided: Record<Decision["verdict"], number>;
  failed: number;
  corrected: number;
}

/**
 * One pass of the verdict job: unrecognized answers of the last `days` days
 * (today and yesterday by default, at most 7)
 * without a verdict go to the model, each decision is recorded for everyone,
 * then matches are corrected. If the model fails, its texts wait for the next run.
 */
export async function runVerdicts(model: VerdictModel = claudeVerdictModel(), days = 2): Promise<VerdictRunResult> {
  const db = supabaseAdmin();
  const config = await repo().getConfig();
  const today = localDate(new Date(), config.timezone);
  const since = addDays(today, -(Math.min(7, Math.max(1, Math.floor(days))) - 1));

  const pending = (await rows(db.rpc("unrecognized_answers", { p_since: since }))).filter((r: any) => r.verdict === null);
  const groups = new Map<string, VerdictGroup>();
  for (const r of pending) {
    if (!groups.has(r.question_id)) {
      if (groups.size >= MAX_QUESTIONS) continue;
      groups.set(r.question_id, { questionId: r.question_id, prompt: r.prompt, answers: [], texts: [] });
    }
    const g = groups.get(r.question_id)!;
    if (g.texts.length < MAX_TEXTS) g.texts.push({ normalized: r.normalized, sample: r.sample });
  }

  const result: VerdictRunResult = { questions: groups.size, decided: { alias: 0, new: 0, wrong: 0, unsure: 0 }, failed: 0, corrected: 0 };
  if (groups.size === 0) return result;

  const ids = [...groups.keys()];
  const [answers, aliases] = await Promise.all([
    rows(db.from("answers").select("id, question_id, canonical").in("question_id", ids).eq("active", true).order("canonical")),
    rows(db.from("answer_aliases").select("answer_id, normalized").in("question_id", ids)),
  ]);
  const spellings = new Map<string, string[]>();
  for (const a of aliases) spellings.set(a.answer_id, [...(spellings.get(a.answer_id) ?? []), a.normalized]);
  for (const a of answers) {
    groups.get(a.question_id)!.answers.push({
      id: a.id,
      canonical: a.canonical,
      spellings: [...new Set([normalizeAnswer(a.canonical), ...(spellings.get(a.id) ?? [])])],
    });
  }

  for (const group of groups.values()) {
    let reply: unknown;
    try {
      reply = await model(group);
    } catch (e) {
      console.error("verdict model failed", e instanceof Error ? e.message : e);
      result.failed += group.texts.length;
      continue;
    }
    if (reply === null) {
      result.failed += group.texts.length;
      continue;
    }
    for (const [normalized, decision] of parseVerdicts(reply, group)) {
      const recorded = await record(db, group.questionId, normalized, decision, today);
      result.decided[recorded]++;
    }
  }

  result.corrected = (await rescoreMatches(db, config, since)).corrected;
  return result;
}

async function record(db: ReturnType<typeof supabaseAdmin>, questionId: string, normalized: string, d: Decision, today: string) {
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
      p_model: VERDICT_MODEL,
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
