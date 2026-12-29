/** Every table of the game with its primary key, which is the order it is read in. */
export const TABLES: Record<string, string[]> = {
  app_config: ["key"],
  categories: ["id"],
  questions: ["id"],
  answers: ["id"],
  answer_aliases: ["id"],
  answer_verdicts: ["question_id", "normalized"],
  crests: ["id"],
  daily_sets: ["date", "locale"],
  daily_set_questions: ["date", "locale", "position"],
  daily_tier_snapshot: ["date", "locale", "answer_id"],
  answer_stats: ["question_id", "answer_id"],
  question_totals: ["question_id"],
  stats_aggregated_days: ["date", "locale"],
  clubs: ["user_id"],
  matches: ["id"],
  match_answers: ["match_id", "position"],
  answer_reports: ["id"],
  push_subscriptions: ["endpoint"],
  rush_runs: ["id"],
  rush_misses: ["question_id", "normalized"],
  duels: ["code"],
};

/** Hundreds of thousands of rows: read in several pieces at once. */
export const BIG = ["answers", "answer_aliases"];

/** Rows with a key above `after` and up to `upTo`; null = no limit on that side. */
export interface Piece {
  after: string | number | null;
  upTo: string | number | null;
}

const PIECES = 16;

export function pieces(table: string, lastAlias: number): Piece[] {
  if (!BIG.includes(table)) return [{ after: null, upTo: null }];
  const edge = (i: number) => (table === "answers" ? `${i.toString(16)}0000000-0000-0000-0000-000000000000` : Math.floor((lastAlias * i) / PIECES));
  return Array.from({ length: PIECES }, (_, i) => ({ after: i === 0 ? null : edge(i), upTo: i === PIECES - 1 ? null : edge(i + 1) }));
}
