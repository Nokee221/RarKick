/* eslint-disable @typescript-eslint/no-explicit-any -- untyped Supabase rows, each is mapped to a typed shape right where it is read. */
import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import {
  applyReview,
  batches,
  categoriesToFill,
  checkGenerated,
  GENERATE_SCHEMA,
  GENERATE_SYSTEM_PROMPT,
  generateMessage,
  REVIEW_SCHEMA,
  REVIEW_SYSTEM_PROMPT,
  reviewMessage,
  type QuestionDraft,
} from "@/domain/aiQuestion";
import { AUDIT_SCHEMA, AUDIT_SYSTEM_PROMPT, analyzeAudit, applyAuditToDraft, auditMessage, type AuditQuestion } from "@/domain/audit";
import { MIN_ANSWERS } from "@/domain/aiQuestion";
import { addDays, localDate } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { insertAnswer } from "./admin";
import { AI_MODEL, AI_PRICES, askJson } from "./claude";
import { repo } from "./http";

/** Each category should have this many approved questions ready to use. */
export const STOCK_TARGET = 7;
const LOCALE = "bs";
const PARALLEL = 4;

export interface QuestionModel {
  generate(category: string, existingPrompts: string[]): Promise<unknown>;
  review(question: QuestionDraft): Promise<unknown>;
  /** Shares, simulated players, missing answers and look-alikes (src/domain/audit.ts). */
  audit(question: AuditQuestion): Promise<unknown>;
  /** Model id, stored with the verdicts it makes. */
  name: string;
}

export function claudeQuestionModel(modelName: string = AI_MODEL, client = new Anthropic()) {
  const tokens = { input: 0, output: 0, model: modelName, cost: 0 };
  const ask = async (system: string, message: string, schema: object, effort: "low" | "medium" | "high") => {
    const r = await askJson(client, { system, message, schema, effort, model: modelName });
    tokens.input += r.inputTokens;
    tokens.output += r.outputTokens;
    const price = AI_PRICES[modelName] ?? AI_PRICES[AI_MODEL];
    tokens.cost = Math.round(((tokens.input * price.input + tokens.output * price.output) / 1e6) * 1000) / 1000;
    return r.json;
  };
  const model: QuestionModel = {
    generate: (category, existing) => ask(GENERATE_SYSTEM_PROMPT, generateMessage(category, existing), GENERATE_SCHEMA, "medium"),
    review: (question) => ask(REVIEW_SYSTEM_PROMPT, reviewMessage(question), REVIEW_SCHEMA, "high"),
    audit: (question) => ask(AUDIT_SYSTEM_PROMPT, auditMessage(question), AUDIT_SCHEMA, "high"),
    name: modelName,
  };
  return { model, tokens };
}

export interface QuestionRunResult {
  created: Array<{ category: string; prompt: string; answers: number; blocked: number }>;
  rejected: Array<{ category: string; reason: string }>;
  failed: number;
}

/**
 * One pass of the question job: for the categories short of stock (emptiest
 * first), at most `max` new questions are written, reviewed and, if they pass
 * every check, saved as approved with source 'ai'.
 */
export async function runQuestions(model: QuestionModel, max: number, target = STOCK_TARGET): Promise<QuestionRunResult> {
  const db = supabaseAdmin();
  const config = await repo().getConfig();
  const today = localDate(new Date(), config.timezone);

  const [categories, questions] = await Promise.all([
    rows(db.from("categories").select("id, name").order("id")),
    rows(db.from("questions").select("category_id, status, last_used_on, prompt").eq("locale", LOCALE)),
  ]);
  const toFill = categoriesToFill(
    categories,
    questions.map((q: any) => ({ categoryId: q.category_id, status: q.status, lastUsedOn: q.last_used_on })),
    addDays(today, -config.questionRepeatDays),
    target,
  );

  const result: QuestionRunResult = { created: [], rejected: [], failed: 0 };
  // Round robin over the categories that need questions.
  const queue: typeof toFill = [];
  for (let round = 0; queue.length < max && toFill.some((c) => c.stock + round < target); round++) {
    for (const c of toFill) if (c.stock + round < target && queue.length < max) queue.push(c);
  }

  // Every existing question, of any category, so the model does not ask the same thing in another category.
  const prompts = () => questions.map((q: any) => q.prompt as string);
  const makeOne = async (category: (typeof queue)[number]) => {
    const existing = prompts();
    try {
      const checked = checkGenerated(await model.generate(category.name, existing), category.id, existing);
      const reviewed = checked.ok ? applyReview(checked.question, await model.review(checked.question)) : checked;
      if (!reviewed.ok) {
        result.rejected.push({ category: category.name, reason: reviewed.reason });
        return;
      }
      const audited = await audit(model, reviewed.question, category.name);
      if (!audited.ok) {
        result.rejected.push({ category: category.name, reason: audited.reason });
        return;
      }
      await save(db, audited.question, audited.blocked, model.name);
      questions.push({ category_id: category.id, status: "approved", last_used_on: null, prompt: audited.question.prompt });
      result.created.push({ category: category.name, prompt: audited.question.prompt, answers: audited.question.answers.length, blocked: audited.blocked.length });
    } catch (e) {
      console.error("question job failed", e instanceof Error ? e.message : e);
      result.failed++;
    }
  };
  // A few at a time, never two of one category together, so a nightly run
  // stays within the route's time limit and sees the questions made before.
  for (const batch of batches(queue, PARALLEL)) await Promise.all(batch.map(makeOne));
  return result;
}

/**
 * Third check, the same as scripts/audit-questions.mts: tiers from estimated
 * shares, aliases and missing answers added, wrong look-alikes to block.
 */
async function audit(
  model: QuestionModel,
  q: QuestionDraft,
  category: string,
): Promise<{ ok: true; question: QuestionDraft; blocked: string[] } | { ok: false; reason: string }> {
  const aq: AuditQuestion = { id: "", category, prompt: q.prompt, answers: q.answers.map((a, i) => ({ id: String(i), ...a })) };
  const findings = analyzeAudit(aq, await model.audit(aq));
  if (!findings) return { ok: false, reason: "Provjera nivoa nije uspjela." };
  const r = applyAuditToDraft(q.answers, findings, (a) => a);
  if (r.answers.length < MIN_ANSWERS) return { ok: false, reason: `Poslije provjere ostalo premalo odgovora (${r.answers.length}).` };
  return { ok: true, question: { ...q, answers: r.answers }, blocked: r.blocked };
}

/** Saved as a draft first and approved last, so a failure halfway leaves only a draft for the admin. */
async function save(db: ReturnType<typeof supabaseAdmin>, q: QuestionDraft, blocked: string[], modelName: string) {
  const row = (await rows(
    db.from("questions")
      .insert({ locale: LOCALE, category_id: q.categoryId, prompt: q.prompt, short_label: q.shortLabel, status: "draft", source: "ai" })
      .select("id")
      .single(),
  )) as { id: string };
  for (const a of q.answers) await insertAnswer(row.id, a);
  // Look-alike wrong words never pass as a typo (src/domain/matchAnswer.ts).
  if (blocked.length) {
    await rows(
      db.from("answer_verdicts").insert(blocked.map((normalized) => ({ question_id: row.id, normalized, verdict: "wrong", decided_by: "ai", model: modelName }))),
    );
  }
  await rows(db.from("questions").update({ status: "approved" }).eq("id", row.id));
}

async function rows(q: PromiseLike<{ data: any; error: { message: string } | null }>): Promise<any> {
  const r = await q;
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
