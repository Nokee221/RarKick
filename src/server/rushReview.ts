/**
 * Review of the answers the lists did not know in "Put do vrha"
 * (docs/PUT-DO-VRHA.md). Apart from the VAR of the daily match: no AI, no
 * verdicts, no corrected results. An accepted answer goes on the question's
 * list, so it counts from then on. Used by the admin tab and `npm run put`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeAnswer } from "@/domain/normalize";
import { pages } from "./supabaseRepo";

export interface RushMiss {
  questionId: string;
  prompt: string;
  normalized: string;
  sample: string;
  count: number;
}

export type MissDecision = { verdict: "wrong" } | { verdict: "alias"; answerId: string } | { verdict: "new"; canonical: string; tier: number };

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Waiting answers, the most frequent first, with the lists of their questions. */
export async function listMisses(db: SupabaseClient, limit: number) {
  const rows = must(
    await db
      .from("rush_misses")
      .select("question_id, normalized, raw_input, count, questions(prompt)", { count: "exact" })
      .eq("reviewed", false)
      .order("count", { ascending: false })
      .order("question_id")
      .order("normalized")
      .limit(limit),
  ) as unknown as Array<{ question_id: string; normalized: string; raw_input: string; count: number; questions: { prompt: string } }>;
  const items: RushMiss[] = rows.map((r) => ({ questionId: r.question_id, prompt: r.questions.prompt, normalized: r.normalized, sample: r.raw_input, count: r.count }));
  const ids = [...new Set(items.map((i) => i.questionId))];
  const answers = ids.length
    ? await pages((a, b) => db.from("answers").select("id, question_id, canonical").in("question_id", ids).eq("active", true).order("canonical").order("id").range(a, b))
    : [];
  const byQuestion: Record<string, Array<{ id: string; canonical: string }>> = {};
  for (const a of answers) (byQuestion[a.question_id as string] ??= []).push({ id: a.id as string, canonical: a.canonical as string });
  return { items, answers: byQuestion };
}

/** Saves one decision. A "new" answer that is already on the list becomes another spelling of it. */
export async function decideMiss(db: SupabaseClient, questionId: string, normalized: string, d: MissDecision): Promise<void> {
  const findSpelling = async (text: string) =>
    must(await db.from("answer_aliases").select("answer_id").eq("question_id", questionId).eq("normalized", text).maybeSingle()) as { answer_id: string } | null;
  const addSpelling = async (answerId: string, text: string) => {
    if (!(await findSpelling(text))) must(await db.from("answer_aliases").insert({ answer_id: answerId, question_id: questionId, normalized: text }));
  };

  if (d.verdict === "alias") await addSpelling(d.answerId, normalized);
  if (d.verdict === "new") {
    const name = normalizeAnswer(d.canonical);
    let answerId = (await findSpelling(name))?.answer_id;
    if (!answerId) {
      answerId = (must(await db.from("answers").insert({ question_id: questionId, canonical: d.canonical, editorial_tier: d.tier }).select("id").single()) as { id: string }).id;
      await addSpelling(answerId, name);
    }
    await addSpelling(answerId, normalized);
  }
  must(await db.from("rush_misses").update({ reviewed: true }).eq("question_id", questionId).eq("normalized", normalized));
}
