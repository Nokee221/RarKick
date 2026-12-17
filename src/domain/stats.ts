/**
 * Game statistics for the admin "Statistika" tab. Pure: the server loads the
 * rows, this turns them into numbers. "Active" = played in the last 7 days.
 */
import { addDays } from "./time";

export const ACTIVE_DAYS = 7;
export const CHART_DAYS = 14;
/** A question needs this many answers before it can be called hard or easy. */
export const MIN_ANSWERS = 5;

export interface StatsInput {
  today: string;
  users: Array<{ id: string }>;
  clubs: Array<{ userId: string; name: string }>;
  matches: Array<{ id: string; userId: string; date: string; finished: boolean; goalsFor: number; goalsAgainst: number }>;
  answers: Array<{ matchId: string; position: number; tier: number; timedOut: boolean }>;
  /** Which question was at which position on which day. */
  daySlots: Array<{ date: string; position: number; questionId: string }>;
  questions: Array<{ id: string; prompt: string; category: string }>;
  pushUserIds: string[];
}

export interface PlayerRow {
  name: string;
  matches: number;
  lastPlayed: string | null;
  playedToday: boolean;
  active: boolean;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface QuestionRow {
  prompt: string;
  category: string;
  answers: number;
  correctPct: number;
}

export interface Stats {
  today: string;
  players: {
    registered: number;
    withClub: number;
    played: number;
    today: number;
    active: number;
    returning: number;
    push: number;
  };
  perDay: Array<{ date: string; matches: number }>;
  list: PlayerRow[];
  answers: {
    total: number;
    correctPct: number;
    timedOutPct: number;
    /** Count per tier: index 0 = wrong/timeout (−2) … 4 = +3. */
    tiers: number[];
  };
  categories: Array<{ name: string; answers: number; correctPct: number }>;
  hardest: QuestionRow[];
  easiest: QuestionRow[];
}

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

export function buildStats(input: StatsInput): Stats {
  const { today } = input;
  const activeFrom = addDays(today, -(ACTIVE_DAYS - 1));

  // Players
  const byUser = new Map<string, StatsInput["matches"]>();
  for (const m of input.matches) byUser.set(m.userId, [...(byUser.get(m.userId) ?? []), m]);
  const list: PlayerRow[] = input.clubs.map((c) => {
    const mine = byUser.get(c.userId) ?? [];
    const done = mine.filter((m) => m.finished);
    const last = mine.reduce<string | null>((a, m) => (a === null || m.date > a ? m.date : a), null);
    return {
      name: c.name,
      matches: mine.length,
      lastPlayed: last,
      playedToday: last === today,
      active: last !== null && last >= activeFrom,
      wins: done.filter((m) => m.goalsFor > m.goalsAgainst).length,
      draws: done.filter((m) => m.goalsFor === m.goalsAgainst).length,
      losses: done.filter((m) => m.goalsFor < m.goalsAgainst).length,
      goalsFor: done.reduce((s, m) => s + m.goalsFor, 0),
      goalsAgainst: done.reduce((s, m) => s + m.goalsAgainst, 0),
    };
  });
  list.sort((a, b) => (b.lastPlayed ?? "").localeCompare(a.lastPlayed ?? "") || b.matches - a.matches || a.name.localeCompare(b.name));

  const playedUsers = [...byUser.values()];
  const days = (ms: StatsInput["matches"]) => new Set(ms.map((m) => m.date)).size;

  // Matches per day, from the first match day (at most CHART_DAYS back)
  const first = input.matches.reduce<string | null>((a, m) => (a === null || m.date < a ? m.date : a), null);
  const perDay: Stats["perDay"] = [];
  if (first) {
    const start = first > addDays(today, -(CHART_DAYS - 1)) ? first : addDays(today, -(CHART_DAYS - 1));
    for (let d = start; d <= today; d = addDays(d, 1)) perDay.push({ date: d, matches: input.matches.filter((m) => m.date === d).length });
  }

  // Answers
  const tiers = [0, 0, 0, 0, 0];
  for (const a of input.answers) tiers[a.tier] = (tiers[a.tier] ?? 0) + 1;
  const total = input.answers.length;
  const correct = total - tiers[0];

  // Per question and category: answer → match day → question at that position
  const matchDate = new Map(input.matches.map((m) => [m.id, m.date]));
  const slot = new Map(input.daySlots.map((s) => [`${s.date}|${s.position}`, s.questionId]));
  const question = new Map(input.questions.map((q) => [q.id, q]));
  const perQuestion = new Map<string, { answers: number; correct: number }>();
  for (const a of input.answers) {
    const date = matchDate.get(a.matchId);
    const id = date && slot.get(`${date}|${a.position}`);
    if (!id) continue;
    const s = perQuestion.get(id) ?? { answers: 0, correct: 0 };
    s.answers++;
    if (a.tier > 0) s.correct++;
    perQuestion.set(id, s);
  }
  const perCategory = new Map<string, { answers: number; correct: number }>();
  const rows: QuestionRow[] = [];
  for (const [id, s] of perQuestion) {
    const q = question.get(id);
    if (!q) continue;
    const c = perCategory.get(q.category) ?? { answers: 0, correct: 0 };
    c.answers += s.answers;
    c.correct += s.correct;
    perCategory.set(q.category, c);
    if (s.answers >= MIN_ANSWERS) rows.push({ prompt: q.prompt, category: q.category, answers: s.answers, correctPct: pct(s.correct, s.answers) });
  }
  const byPct = [...rows].sort((a, b) => a.correctPct - b.correctPct || b.answers - a.answers);

  return {
    today,
    players: {
      registered: input.users.length,
      withClub: input.clubs.length,
      played: byUser.size,
      today: playedUsers.filter((ms) => ms.some((m) => m.date === today)).length,
      active: playedUsers.filter((ms) => ms.some((m) => m.date >= activeFrom)).length,
      returning: playedUsers.filter((ms) => days(ms) >= 2).length,
      push: new Set(input.pushUserIds).size,
    },
    perDay,
    list,
    answers: { total, correctPct: pct(correct, total), timedOutPct: pct(input.answers.filter((a) => a.timedOut).length, total), tiers },
    categories: [...perCategory]
      .map(([name, s]) => ({ name, answers: s.answers, correctPct: pct(s.correct, s.answers) }))
      .sort((a, b) => a.correctPct - b.correctPct),
    hardest: byPct.slice(0, 5),
    // With few questions the two lists would repeat each other.
    easiest: [...byPct].reverse().slice(0, Math.min(5, Math.max(0, byPct.length - 5))),
  };
}
