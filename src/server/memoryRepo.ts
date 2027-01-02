/**
 * In-memory GameRepo for tests. It mirrors the guarantees of the database:
 * unique club names (any case), one match per player per day, and atomic,
 * position-checked answer writes (supabase/migrations/*_game_functions.sql).
 */

import { DEFAULT_CONFIG, type GameConfig } from "@/domain/config";
import type { QuestionCandidate } from "@/domain/dailySet";
import { normalizeAnswer } from "@/domain/normalize";
import type { AnswerTier } from "@/domain/tiers";
import { pageOf, rankWithout, type AnswerRow, type VarInfo, type Club, type DayInfo, type DayQuestion, type GameRepo, type LeaderboardRow, type MatchRow, type SnapshotRow, type TierInputRow } from "./repo";

export interface SeedQuestion {
  id: string;
  categoryId: number;
  category: string;
  prompt: string;
  shortLabel?: string;
  lastUsedOn?: string | null;
  status?: "draft" | "approved" | "archived";
  answers: Array<{ id: string; canonical: string; aliases?: string[]; editorialTier: AnswerTier; count?: number }>;
  totalAnswers?: number;
}

export class MemoryRepo implements GameRepo {
  config: GameConfig = { ...DEFAULT_CONFIG };
  questions = new Map<string, SeedQuestion>();
  crestIds: number[] = [];
  days = new Map<string, DayInfo>();
  snapshots = new Map<string, SnapshotRow[]>();
  clubs = new Map<string, Club>();
  matches = new Map<string, MatchRow>();
  answers = new Map<string, AnswerRow[]>();
  verdicts: VarInfo["verdicts"] = [];
  /** "date|locale" of aggregated days. */
  finalDays = new Set<string>();
  private nextId = 1;

  constructor(questions: SeedQuestion[] = []) {
    for (const q of questions) this.questions.set(q.id, q);
  }

  async getConfig() {
    return this.config;
  }

  /** Same rules as the SQL function public.leaderboard. */
  async leaderboard(from: string | null, to: string | null): Promise<LeaderboardRow[]> {
    const full = this.config.answerSeconds * 1000;
    const byUser = new Map<string, LeaderboardRow & { times: number[] }>();
    for (const m of this.matches.values()) {
      if (m.status !== "finished" || (from && m.date < from) || (to && m.date > to)) continue;
      const club = this.clubs.get(m.userId);
      if (!club) continue;
      const r =
        byUser.get(m.userId) ??
        { rank: 0, userId: m.userId, clubName: club.name, displayName: club.displayName, crestId: club.crestId, crestColor: club.crestColor,
          played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDiff: 0, points: 0, avgAnswerMs: full, times: [] };
      r.played++;
      if (m.goalsFor > m.goalsAgainst) r.won++;
      else if (m.goalsFor === m.goalsAgainst) r.drawn++;
      else r.lost++;
      r.goalsFor += m.goalsFor;
      r.goalsAgainst += m.goalsAgainst;
      r.times.push(...(this.answers.get(m.id) ?? []).map((a) => a.answerMs));
      byUser.set(m.userId, r);
    }
    const rows = [...byUser.values()].map(({ times, ...r }) => ({
      ...r,
      goalDiff: r.goalsFor - r.goalsAgainst,
      points: r.won * 3 + r.drawn,
      avgAnswerMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : full,
    }));
    const key = (r: LeaderboardRow) => [-r.points, -r.goalDiff, -r.goalsFor, -r.won, r.avgAnswerMs];
    const cmp = (a: LeaderboardRow, b: LeaderboardRow) => {
      const ka = key(a), kb = key(b);
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return 0;
    };
    rows.sort((a, b) => cmp(a, b) || a.clubName.localeCompare(b.clubName));
    rows.forEach((r, i) => (r.rank = i > 0 && cmp(rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1));
    return rows;
  }

  async leaderboardPage(from: string | null, to: string | null, userId: string | null, top: number, around: number, skip: string[] = []) {
    return pageOf(rankWithout(await this.leaderboard(from, to), skip), userId, top, around);
  }

  async getDay(date: string, locale: string) {
    const day = this.days.get(`${date}:${locale}`);
    return day ? structuredClone(day) : null;
  }

  async listCandidates(): Promise<QuestionCandidate[]> {
    return [...this.questions.values()]
      .filter((q) => (q.status ?? "approved") === "approved")
      .map((q) => ({ id: q.id, categoryId: q.categoryId, lastUsedOn: q.lastUsedOn ?? null }));
  }

  async listActiveCrestIds() {
    return this.crestIds;
  }

  async getTierInputs(questionIds: string[]): Promise<TierInputRow[]> {
    return questionIds.flatMap((id) => {
      const q = this.questions.get(id)!;
      return q.answers.map((a) => ({
        answerId: a.id,
        questionId: id,
        editorialTier: a.editorialTier,
        answerCount: a.count ?? 0,
        totalAnswers: q.totalAnswers ?? 0,
      }));
    });
  }

  async prepareDay(input: Parameters<GameRepo["prepareDay"]>[0]) {
    const key = `${input.date}:${input.locale}`;
    const existing = this.days.get(key);
    if (existing?.prepared) return false;
    const keep = existing && (existing.published || input.source === "manual");
    this.days.set(key, {
      date: input.date,
      locale: input.locale,
      opponent: keep ? existing.opponent : input.opponent,
      published: true,
      prepared: true,
      questionIds: keep && existing.questionIds.length ? existing.questionIds : input.questionIds,
    });
    this.snapshots.set(key, input.snapshot);
    for (const id of input.questionIds) this.questions.get(id)!.lastUsedOn = input.date;
    return true;
  }

  async readDayForCheck(date: string, locale: string) {
    const day = this.days.get(`${date}:${locale}`);
    if (!day) return null;
    return { day, answers: day.prepared ? await Promise.all(day.questionIds.map((id) => this.getSnapshotAnswers(date, locale, id))) : [] };
  }

  async addToSnapshot(date: string, locale: string, rows: SnapshotRow[]) {
    const list = this.snapshots.get(`${date}:${locale}`)!;
    for (const r of rows) if (!list.some((s) => s.answerId === r.answerId)) list.push(r);
  }

  async getDayQuestion(date: string, locale: string, position: number): Promise<DayQuestion> {
    const id = this.days.get(`${date}:${locale}`)!.questionIds[position];
    const q = this.questions.get(id)!;
    return { questionId: id, prompt: q.prompt, shortLabel: q.shortLabel ?? q.prompt.slice(0, 20), category: q.category };
  }

  async getSnapshotAnswers(date: string, locale: string, questionId: string) {
    const q = this.questions.get(questionId)!;
    return this.snapshots
      .get(`${date}:${locale}`)!
      .filter((s) => s.questionId === questionId)
      .map((s) => {
        const a = q.answers.find((x) => x.id === s.answerId)!;
        return { answerId: a.id, canonical: a.canonical, aliases: (a.aliases ?? []).map(normalizeAnswer), tier: s.tier };
      });
  }

  async getQuestion(id: string) {
    const q = this.questions.get(id)!;
    return { questionId: id, prompt: q.prompt, shortLabel: q.shortLabel ?? q.prompt.slice(0, 20), category: q.category };
  }

  async getLiveAnswers(questionId: string) {
    return this.questions
      .get(questionId)!
      .answers.map((a) => ({ answerId: a.id, canonical: a.canonical, aliases: (a.aliases ?? []).map(normalizeAnswer), tier: a.editorialTier }));
  }

  async isJudgedWrong(questionId: string, normalized: string) {
    return this.verdicts.some((v) => v.questionId === questionId && v.normalized === normalized && v.verdict === "wrong");
  }

  async getClub(userId: string) {
    return this.clubs.get(userId) ?? null;
  }

  async createClub(club: Club) {
    if (this.clubs.has(club.userId)) return "exists" as const;
    const lower = club.name.toLowerCase();
    if ([...this.clubs.values()].some((c) => c.name.toLowerCase() === lower)) return "name_taken" as const;
    this.clubs.set(club.userId, club);
    return "ok" as const;
  }

  async updateClub(club: Club) {
    const lower = club.name.toLowerCase();
    if ([...this.clubs.values()].some((c) => c.userId !== club.userId && c.name.toLowerCase() === lower)) return "name_taken" as const;
    this.clubs.set(club.userId, club);
    return "ok" as const;
  }

  async listTiers(matchIds: string[]) {
    return new Map(matchIds.map((id) => [id, (this.answers.get(id) ?? []).map((a) => a.tier)]));
  }

  async getMatch(userId: string, date: string) {
    const m = [...this.matches.values()].find((x) => x.userId === userId && x.date === date);
    return m ? { ...m } : null;
  }

  async listFinishedMatches(userId: string, from: string, to: string) {
    return [...this.matches.values()]
      .filter((x) => x.userId === userId && x.status === "finished" && x.date >= from && x.date <= to)
      .map((x) => ({ ...x }));
  }

  async getOpenMatch(userId: string) {
    const open = [...this.matches.values()]
      .filter((x) => x.userId === userId && x.status === "in_progress")
      .sort((a, b) => b.date.localeCompare(a.date));
    return open[0] ? { ...open[0] } : null;
  }

  async listOpenMatches(before: string) {
    return [...this.matches.values()].filter((x) => x.status === "in_progress" && x.date < before).map((x) => ({ ...x }));
  }

  async createMatch(userId: string, date: string, locale: string) {
    const existing = await this.getMatch(userId, date);
    if (existing) return existing;
    const row: MatchRow = {
      id: `m${this.nextId++}`,
      userId,
      date,
      locale,
      status: "in_progress",
      currentPosition: 0,
      ballPos: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      questionStartedAt: null,
    };
    this.matches.set(row.id, row);
    this.answers.set(row.id, []);
    return { ...row };
  }

  async getVarInfo(date: string, locale: string, questionIds: string[], texts: string[]) {
    return {
      verdicts: this.verdicts.filter((v) => questionIds.includes(v.questionId) && texts.includes(v.normalized)),
      dayFinal: this.finalDays.has(`${date}|${locale}`),
    };
  }

  async getMatchAnswers(matchId: string) {
    return [...(this.answers.get(matchId) ?? [])];
  }

  async startQuestion(matchId: string, position: number, at: number) {
    const m = this.matches.get(matchId)!;
    if (m.status === "in_progress" && m.currentPosition === position && m.questionStartedAt === null) {
      m.questionStartedAt = at;
      return true;
    }
    return false;
  }

  async applyAnswers(matchId: string, fromPosition: number, answers: AnswerRow[], update: Parameters<GameRepo["applyAnswers"]>[3]) {
    const m = this.matches.get(matchId)!;
    if (m.status !== "in_progress" || m.currentPosition !== fromPosition) return false;
    Object.assign(m, update, { questionStartedAt: null });
    this.answers.get(matchId)!.push(...answers);
    return true;
  }
}
