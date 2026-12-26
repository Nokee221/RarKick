/**
 * Automatic daily set (docs/ARCHITECTURE.md § 6): when no set was published,
 * pick approved questions from different categories that were not used recently.
 * If too few categories have such a question, the longest unused ones fill the
 * gap, so a day is never left without a match.
 */

import { addDays } from "./time";

export interface QuestionCandidate {
  id: string;
  categoryId: number;
  /** "YYYY-MM-DD" or null if never used. */
  lastUsedOn: string | null;
}

export class NotEnoughQuestionsError extends Error {
  constructor(public readonly categoriesAvailable: number, public readonly needed: number) {
    super(`Only ${categoriesAvailable} categories have approved questions, ${needed} needed`);
  }
}

/**
 * Different categories, drawn in proportion to how many usable questions each
 * has. With equal odds a category of ten questions came up as often as one of
 * a hundred.
 */
function pickCategories(byCategory: Map<number, QuestionCandidate[]>, count: number, random: () => number): number[] {
  const left = [...byCategory].map(([id, questions]) => ({ id, weight: questions.length }));
  const picked: number[] = [];
  while (picked.length < count) {
    let roll = random() * left.reduce((sum, c) => sum + c.weight, 0);
    let i = 0;
    while (i < left.length - 1 && roll >= left[i].weight) roll -= left[i++].weight;
    picked.push(left.splice(i, 1)[0].id);
  }
  return picked;
}

export function pickDailyQuestions(
  candidates: QuestionCandidate[],
  options: { date: string; repeatDays: number; count: number },
  random: () => number,
): string[] {
  const cutoff = addDays(options.date, -options.repeatDays);
  const usable = candidates.filter((q) => q.lastUsedOn === null || q.lastUsedOn <= cutoff);

  const byCategory = new Map<number, QuestionCandidate[]>();
  for (const q of usable) {
    byCategory.set(q.categoryId, [...(byCategory.get(q.categoryId) ?? []), q]);
  }
  if (byCategory.size < options.count) {
    const longestUnused = new Map<number, QuestionCandidate>();
    for (const q of candidates) {
      if (byCategory.has(q.categoryId)) continue;
      const best = longestUnused.get(q.categoryId);
      if (!best || q.lastUsedOn! < best.lastUsedOn!) longestUnused.set(q.categoryId, q);
    }
    const spare = [...longestUnused.values()].sort((a, b) => (a.lastUsedOn! < b.lastUsedOn! ? -1 : 1));
    for (const q of spare.slice(0, options.count - byCategory.size)) byCategory.set(q.categoryId, [q]);
  }
  if (byCategory.size < options.count) {
    throw new NotEnoughQuestionsError(byCategory.size, options.count);
  }

  const categories = pickCategories(byCategory, options.count, random);
  return categories.map((c) => {
    // Prefer questions that were never used, then the longest unused.
    const pool = byCategory.get(c)!;
    const oldest = pool.reduce<string | null>(
      (min, q) => (q.lastUsedOn === null || min === null ? null : q.lastUsedOn < min ? q.lastUsedOn : min),
      pool[0].lastUsedOn,
    );
    const best = pool.filter((q) => q.lastUsedOn === oldest);
    return best[Math.floor(random() * best.length)].id;
  });
}
