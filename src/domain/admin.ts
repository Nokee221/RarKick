/** Input rules for the admin screens: questions, answers, daily sets, verdicts. */

import { buildAnswerIndex, type AnswerDefinition } from "./matchAnswer";
import { normalizeAnswer } from "./normalize";

export type FieldErrors = Record<string, string>;

export interface QuestionInput {
  categoryId: number;
  prompt: string;
  shortLabel: string;
}

export interface AnswerInput {
  canonical: string;
  tier: 1 | 2 | 3 | 4;
  aliases: string[];
}

export const QUESTION_STATUSES = ["draft", "approved", "archived"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

const text = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

export function parseQuestion(body: Record<string, unknown>): { value: QuestionInput; errors: FieldErrors } {
  const prompt = text(body.prompt);
  const shortLabel = text(body.shortLabel);
  const categoryId = Number(body.categoryId);
  const errors: FieldErrors = {};
  if (prompt.length < 5 || prompt.length > 200) errors.prompt = "Pitanje mora imati 5–200 znakova.";
  if (shortLabel.length < 2 || shortLabel.length > 40) errors.shortLabel = "Kratki naziv mora imati 2–40 znakova.";
  if (!Number.isInteger(categoryId) || categoryId < 1) errors.categoryId = "Izaberi kategoriju.";
  return { value: { prompt, shortLabel, categoryId }, errors };
}

export function parseAnswer(body: Record<string, unknown>): { value: AnswerInput; errors: FieldErrors } {
  const canonical = text(body.canonical);
  const tier = Number(body.tier);
  const raw = Array.isArray(body.aliases) ? body.aliases : [];
  const aliases = [...new Set(raw.map(text).filter(Boolean))];
  const errors: FieldErrors = {};
  if (canonical.length < 1 || canonical.length > 60 || !normalizeAnswer(canonical)) errors.canonical = "Odgovor mora imati 1–60 znakova.";
  if (![1, 2, 3, 4].includes(tier)) errors.tier = "Izaberi nivo 1–4.";
  if (aliases.some((a) => a.length > 60 || !normalizeAnswer(a))) errors.aliases = "Svaki sinonim mora imati 1–60 znakova sa slovima ili brojevima.";
  return { value: { canonical, tier: tier as AnswerInput["tier"], aliases }, errors };
}

/** Normalized spellings to store for an answer: the canonical name plus aliases, without duplicates. */
export function spellings(answer: Pick<AnswerInput, "canonical" | "aliases">): string[] {
  return [...new Set([answer.canonical, ...answer.aliases].map(normalizeAnswer).filter(Boolean))];
}

/** Returns an error message when two answers of a question share a spelling. */
export function spellingConflict(answers: AnswerDefinition[]): string | null {
  try {
    buildAnswerIndex(answers);
    return null;
  } catch {
    const seen = new Map<string, string>();
    for (const a of answers) {
      for (const s of spellings(a)) {
        const other = seen.get(s);
        if (other && other !== a.canonical) return `Zapis „${s}" već pripada odgovoru „${other}".`;
        seen.set(s, a.canonical);
      }
    }
    return "Dva odgovora imaju isti zapis.";
  }
}

export interface SetCandidate {
  id: string;
  status: QuestionStatus;
  categoryId: number;
}

export const SET_SIZE = 8;

/** A manual daily set: exactly 8 different approved questions. Mixed categories are recommended, not required. */
export function checkDailySet(ids: string[], questions: SetCandidate[]): { error: string | null; warning: string | null } {
  if (ids.length !== SET_SIZE) return { error: `Set mora imati tačno ${SET_SIZE} pitanja.`, warning: null };
  if (new Set(ids).size !== ids.length) return { error: "Isto pitanje je izabrano dva puta.", warning: null };
  const byId = new Map(questions.map((q) => [q.id, q]));
  if (ids.some((id) => !byId.has(id))) return { error: "Neko pitanje ne postoji.", warning: null };
  if (ids.some((id) => byId.get(id)!.status !== "approved")) return { error: "Sva pitanja moraju biti odobrena.", warning: null };
  const categories = new Set(ids.map((id) => byId.get(id)!.categoryId)).size;
  return { error: null, warning: categories < SET_SIZE ? `Pitanja su iz ${categories} kategorija; preporuka je 8 različitih.` : null };
}

export type VerdictInput =
  | { verdict: "alias"; answerId: string }
  | { verdict: "new"; canonical: string; tier: 1 | 2 | 3 | 4 }
  | { verdict: "wrong" };

export function parseVerdict(body: Record<string, unknown>): VerdictInput | null {
  if (body.verdict === "alias" && typeof body.answerId === "string" && body.answerId) return { verdict: "alias", answerId: body.answerId };
  if (body.verdict === "wrong") return { verdict: "wrong" };
  if (body.verdict === "new") {
    const { value, errors } = parseAnswer({ canonical: body.canonical, tier: body.tier });
    if (errors.canonical || errors.tier) return null;
    return { verdict: "new", canonical: value.canonical, tier: value.tier };
  }
  return null;
}
