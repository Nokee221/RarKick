import type { GameConfig } from "@/domain/config";
import { matchAnswer } from "@/domain/matchAnswer";
import { resolveTier } from "@/domain/tiers";
import { indexOf } from "./game";
import { LOCALE, type GameRepo } from "./repo";

export interface DayCheck {
  date: string;
  /** Places (1–8) whose answer list was missing and has been filled in. */
  repaired: number[];
  /** What the check cannot repair by itself, in words for the admin. */
  problems: string[];
}

/**
 * Checks that a drawn match can really be played: the right number of
 * questions, a list of accepted answers for each, and every spelling on it
 * recognized as its own answer. On 2.1.2027 three questions had no list, so
 * every answer to them counted as wrong.
 *
 * A list with less than half of the question's active answers is filled up.
 * Smaller gaps are left alone: an answer switched on during the day waits for
 * the next one. Null if the day is not drawn yet. Reads past the shared cache.
 */
export async function checkDay(repo: GameRepo, date: string, config: GameConfig, locale = LOCALE): Promise<DayCheck | null> {
  let data = await repo.readDayForCheck(date, locale);
  if (!data?.day.prepared) return null;
  const { questionIds } = data.day;
  const result: DayCheck = { date, repaired: [], problems: [] };

  if (questionIds.length !== config.questionsPerMatch) result.problems.push(`broj pitanja je ${questionIds.length}, a treba ${config.questionsPerMatch}`);
  if (questionIds.length === 0) return result;

  const active = await repo.getTierInputs(questionIds);
  const thin = questionIds.filter((id, i) => {
    const all = active.filter((a) => a.questionId === id);
    const listed = new Set(data!.answers[i].map((a) => a.answerId));
    return all.filter((a) => listed.has(a.answerId)).length * 2 < all.length;
  });
  if (thin.length) {
    const rows = active.filter((a) => thin.includes(a.questionId)).map((a) => ({ answerId: a.answerId, questionId: a.questionId, ...resolveTier(a, config) }));
    await repo.addToSnapshot(date, locale, rows);
    data = (await repo.readDayForCheck(date, locale))!;
    result.repaired = thin.map((id) => questionIds.indexOf(id) + 1);
  }

  data.answers.forEach((answers, i) => {
    if (answers.length === 0) return void result.problems.push(`pitanje ${i + 1} nema nijedan odgovor`);
    try {
      const index = indexOf(answers);
      const lost = answers.filter((a) => {
        const m = matchAnswer(index, a.canonical);
        return !m.matched || m.answerId !== a.answerId;
      });
      if (lost.length) result.problems.push(`pitanje ${i + 1} ne priznaje odgovora: ${lost.length}`);
    } catch {
      // The index refuses a spelling that belongs to two answers; the game would fail on it too.
      result.problems.push(`pitanje ${i + 1} ima isti naziv kod dva odgovora`);
    }
  });
  return result;
}

/** One line for the admin's phone, or null if everything was in order. */
export function checkMessage(checks: DayCheck[]): string | null {
  const lines = checks.flatMap((c) => {
    const [, month, day] = c.date.split("-").map(Number);
    const parts = [...(c.repaired.length ? [`dopunjen spisak odgovora za pitanje ${c.repaired.join(", ")}`] : []), ...c.problems];
    return parts.length ? [`Utakmica ${day}.${month}: ${parts.join("; ")}.`] : [];
  });
  return lines.length ? lines.join(" ") : null;
}
