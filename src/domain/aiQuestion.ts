/**
 * AI-made questions (docs/GAME_DESIGN.md § 2, docs/ARCHITECTURE.md § 11).
 *
 * One model call writes a question with its answer list, a second call reviews
 * the list, and the code below decides: a question that breaks a rule is
 * rejected, an answer the review calls wrong is dropped.
 */

import { parseAnswer, parseQuestion, spellingConflict, type AnswerInput, type QuestionInput } from "./admin";
import { normalizeAnswer } from "./normalize";

/** A question needs this many correct answers, so rare answers exist. */
export const MIN_ANSWERS = 15;
const MAX_ANSWERS = 120;

export interface QuestionDraft extends QuestionInput {
  answers: AnswerInput[];
}

export type Checked = { ok: true; question: QuestionDraft } | { ok: false; reason: string };

/** "npr. vuk, medvjed" in a question gives the answer away. */
export const GIVES_EXAMPLES = /\bnpr\.|\bna primjer\b|\bkao što su\b|\bpoput\b/i;

export const GENERATE_SYSTEM_PROMPT = `You write questions for a daily Bosnian-language trivia game played in Bosnia and Herzegovina. Every question asks the player to name ONE item of a category ("Navedi …"), and every correct item counts. Common answers score little, rare ones score more, so a good question has many correct answers, from obvious to obscure, and a clear rule for what is correct.

Write the question in Bosnian (ijekavian, Latin script), starting with "Navedi", at most 120 characters. Give a short label of 2–40 characters for the results screen. Never put example answers in the question (no "npr.", "na primjer", "kao što su", "poput"): an example hands every player the same answer.

List the correct answers as completely as you can (at least 25 when the category allows it). For each answer:
- "canonical": the usual Bosnian name, Latin script, properly capitalized.
- "aliases": other spellings players might type: English or original-language names, Serbian/Croatian variants, common short forms, and Bosnian case forms that differ from the name (genitive, accusative). No spellings that belong to another answer.
- "tier": how many players would think of it: 1 common (over 8%), 2 medium (2–8%), 3 rare (0.5–2%), 4 very rare (under 0.5%). Most answers are 3 or 4; only a few are 1.

Only facts you are sure of. Avoid questions whose answers change often, depend on opinion, or that are too close to the existing questions you are shown.`;

export const REVIEW_SYSTEM_PROMPT = `You check a question and answer list for a Bosnian-language trivia game, where the player names one item of a category. Answer strictly:
- "question_ok": false if the question is ambiguous, factually broken, opinion-based, or has too few correct answers; otherwise true.
- "wrong_answers": the numbers of listed answers that are NOT correct for the question as asked, or that duplicate another listed answer.
- "note": one short sentence on what you found.`;

const stringArray = { type: "array", items: { type: "string" } } as const;

export const GENERATE_SCHEMA = {
  type: "object",
  properties: {
    prompt: { type: "string" },
    short_label: { type: "string" },
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: { canonical: { type: "string" }, aliases: stringArray, tier: { type: "integer" } },
        required: ["canonical", "aliases", "tier"],
        additionalProperties: false,
      },
    },
  },
  required: ["prompt", "short_label", "answers"],
  additionalProperties: false,
} as const;

export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    question_ok: { type: "boolean" },
    wrong_answers: { type: "array", items: { type: "integer" } },
    note: { type: "string" },
  },
  required: ["question_ok", "wrong_answers", "note"],
  additionalProperties: false,
} as const;

export function generateMessage(category: string, existingPrompts: string[]): string {
  const existing = existingPrompts.length ? existingPrompts.map((p) => `- ${p}`).join("\n") : "(none)";
  return `Category: ${category}

Existing questions in all categories (do not repeat any of them or ask nearly the same thing, even in other words):
${existing}

Write one new question.`;
}

export function reviewMessage(q: QuestionDraft): string {
  const list = q.answers.map((a, i) => `${i + 1}. ${a.canonical}`).join("\n");
  return `Question: ${q.prompt}\n\nAnswers:\n${list}`;
}

/**
 * Checks the generated question against the same rules as the admin screen,
 * plus: enough answers, no duplicate of an existing question.
 */
export function checkGenerated(reply: unknown, categoryId: number, existingPrompts: string[]): Checked {
  const r = reply as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return { ok: false, reason: "Odgovor nije u traženom obliku." };

  const { value, errors } = parseQuestion({ prompt: r.prompt, shortLabel: r.short_label, categoryId });
  if (Object.keys(errors).length) return { ok: false, reason: Object.values(errors)[0] };
  if (!value.prompt.startsWith("Navedi ")) return { ok: false, reason: "Pitanje ne počinje s „Navedi“." };
  if (GIVES_EXAMPLES.test(value.prompt)) return { ok: false, reason: "Pitanje daje primjer odgovora." };
  const key = normalizeAnswer(value.prompt);
  if (existingPrompts.some((p) => normalizeAnswer(p) === key)) return { ok: false, reason: "Isto pitanje već postoji." };

  const raw = Array.isArray(r.answers) ? r.answers : [];
  const answers: AnswerInput[] = [];
  const canonicals = new Set<string>();
  for (const item of raw) {
    const parsed = parseAnswer((item ?? {}) as Record<string, unknown>);
    if (Object.keys(parsed.errors).length) continue; // a bad answer is dropped, not the question
    const c = normalizeAnswer(parsed.value.canonical);
    if (canonicals.has(c)) continue;
    canonicals.add(c);
    answers.push(parsed.value);
  }
  if (answers.length > MAX_ANSWERS) return { ok: false, reason: `Previše odgovora (${answers.length}).` };

  const clean = dropSharedAliases(answers);
  const conflict = spellingConflict(clean.map((a, i) => ({ id: String(i), canonical: a.canonical, aliases: a.aliases, editorialTier: a.tier })));
  if (conflict) return { ok: false, reason: conflict };
  if (clean.length < MIN_ANSWERS) return { ok: false, reason: `Premalo tačnih odgovora (${clean.length}, treba ${MIN_ANSWERS}).` };
  return { ok: true, question: { ...value, answers: clean } };
}

/** An alias two answers share is ambiguous: it is removed from both. Canonical names stay. */
function dropSharedAliases(answers: AnswerInput[]): AnswerInput[] {
  const owners = new Map<string, Set<number>>();
  answers.forEach((a, i) => {
    for (const s of [a.canonical, ...a.aliases].map(normalizeAnswer)) {
      if (!owners.has(s)) owners.set(s, new Set());
      owners.get(s)!.add(i);
    }
  });
  return answers.map((a) => ({ ...a, aliases: a.aliases.filter((al) => owners.get(normalizeAnswer(al))!.size === 1) }));
}

/** Applies the review: a rejected question fails, wrong answers are dropped. */
export function applyReview(q: QuestionDraft, review: unknown): Checked {
  const r = review as Record<string, unknown> | null;
  if (!r || typeof r.question_ok !== "boolean" || !Array.isArray(r.wrong_answers)) {
    return { ok: false, reason: "Provjera nije u traženom obliku." };
  }
  const note = typeof r.note === "string" ? r.note.slice(0, 200) : "";
  if (!r.question_ok) return { ok: false, reason: `Provjera je odbila pitanje: ${note}` };
  const wrong = new Set(r.wrong_answers.filter((n): n is number => Number.isInteger(n)));
  const answers = q.answers.filter((_, i) => !wrong.has(i + 1));
  if (answers.length < MIN_ANSWERS) return { ok: false, reason: `Poslije provjere ostalo premalo odgovora (${answers.length}).` };
  return { ok: true, question: { ...q, answers } };
}

/**
 * Which categories need questions: those with fewer than `target` approved
 * questions that can be used today, the emptiest first.
 */
export function categoriesToFill(
  categories: Array<{ id: number; name: string }>,
  questions: Array<{ categoryId: number; status: string; lastUsedOn: string | null }>,
  cutoff: string,
  target: number,
): Array<{ id: number; name: string; stock: number }> {
  return categories
    .map((c) => ({
      ...c,
      stock: questions.filter((q) => q.categoryId === c.id && q.status === "approved" && (q.lastUsedOn === null || q.lastUsedOn <= cutoff)).length,
    }))
    .filter((c) => c.stock < target)
    .sort((a, b) => a.stock - b.stock || a.id - b.id);
}

/** Splits a queue into batches of at most `size` run together, keeping the order; a batch never holds one category twice. */
export function batches<T extends { id: number }>(queue: T[], size: number): T[][] {
  const out: T[][] = [];
  for (const item of queue) {
    const last = out[out.length - 1];
    if (last && last.length < size && !last.some((x) => x.id === item.id)) last.push(item);
    else out.push([item]);
  }
  return out;
}
