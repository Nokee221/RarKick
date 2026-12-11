/**
 * In-memory GameRepo for tests. It mirrors the guarantees of the database:
 * unique club names (any case), one match per player per day, and atomic,
 * position-checked answer writes (supabase/migrations/*_game_functions.sql).
 */

import { DEFAULT_CONFIG, type GameConfig } from "@/domain/config";
import type { QuestionCandidate } from "@/domain/dailySet";
import { normalizeAnswer } from "@/domain/normalize";
import type { AnswerTier } from "@/domain/tiers";
import type { AnswerRow, Club, DayInfo, DayQuestion, GameRepo, MatchRow, SnapshotRow, TierInputRow } from "./repo";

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
  private nextId = 1;

  constructor(questions: SeedQuestion[] = []) {
    for (const q of questions) this.questions.set(q.id, q);
  }

  async getConfig() {
    return this.config;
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

  async getMatch(userId: string, date: string) {
    const m = [...this.matches.values()].find((x) => x.userId === userId && x.date === date);
    return m ? { ...m } : null;
  }

  async getOpenMatch(userId: string) {
    const open = [...this.matches.values()]
      .filter((x) => x.userId === userId && x.status === "in_progress")
      .sort((a, b) => b.date.localeCompare(a.date));
    return open[0] ? { ...open[0] } : null;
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

  async getMatchAnswers(matchId: string) {
    return [...(this.answers.get(matchId) ?? [])];
  }

  async startQuestion(matchId: string, position: number, at: number) {
    const m = this.matches.get(matchId)!;
    if (m.status === "in_progress" && m.currentPosition === position && m.questionStartedAt === null) {
      m.questionStartedAt = at;
    }
  }

  async applyAnswers(matchId: string, fromPosition: number, answers: AnswerRow[], update: Parameters<GameRepo["applyAnswers"]>[3]) {
    const m = this.matches.get(matchId)!;
    if (m.status !== "in_progress" || m.currentPosition !== fromPosition) return false;
    Object.assign(m, update, { questionStartedAt: null });
    this.answers.get(matchId)!.push(...answers);
    return true;
  }
}
