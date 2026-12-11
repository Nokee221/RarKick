/**
 * Automatic daily set (docs/ARCHITECTURE.md § 6): when no set was published,
 * pick approved questions from different categories that were not used recently.
 */

import { shuffled } from "./random";
import { addDays } from "./time";

export interface QuestionCandidate {
  id: string;
  categoryId: number;
  /** "YYYY-MM-DD" or null if never used. */
  lastUsedOn: string | null;
}

export class NotEnoughQuestionsError extends Error {
  constructor(public readonly categoriesAvailable: number, public readonly needed: number) {
    super(`Only ${categoriesAvailable} categories have usable questions, ${needed} needed`);
  }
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
    throw new NotEnoughQuestionsError(byCategory.size, options.count);
  }

  const categories = shuffled([...byCategory.keys()], random).slice(0, options.count);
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
