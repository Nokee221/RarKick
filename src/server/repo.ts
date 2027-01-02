/**
 * Everything the game services need from storage. The Supabase implementation
 * lives in supabaseRepo.ts; tests use the in-memory one in memoryRepo.ts.
 */

import type { Goal } from "@/domain/ball";
import type { GameConfig, Tier } from "@/domain/config";
import type { QuestionCandidate } from "@/domain/dailySet";
import type { Opponent } from "@/domain/opponent";
import type { AnswerTier } from "@/domain/tiers";

export const LOCALE = "bs";

export interface DayInfo {
  date: string;
  locale: string;
  opponent: Opponent;
  published: boolean;
  prepared: boolean;
  /** Ordered by position. */
  questionIds: string[];
}

export interface DayQuestion {
  questionId: string;
  prompt: string;
  shortLabel: string;
  category: string;
}

export interface SnapshotAnswer {
  answerId: string;
  canonical: string;
  /** Normalized spellings (answer_aliases). */
  aliases: string[];
  tier: AnswerTier;
}

export interface TierInputRow {
  answerId: string;
  questionId: string;
  editorialTier: AnswerTier;
  answerCount: number;
  totalAnswers: number;
}

export interface SnapshotRow {
  answerId: string;
  questionId: string;
  tier: AnswerTier;
  source: "stats" | "editorial";
}

export interface Club {
  userId: string;
  name: string;
  displayName: string;
  crestId: number | null;
  crestColor: number;
}

export interface MatchRow {
  id: string;
  userId: string;
  date: string;
  locale: string;
  status: "in_progress" | "finished";
  currentPosition: number;
  ballPos: number;
  goalsFor: number;
  goalsAgainst: number;
  /** ms since epoch */
  questionStartedAt: number | null;
  /** A verdict changed the result after the answers were given. */
  corrected?: boolean;
  /** ms since epoch, null while the match is open. */
  finishedAt?: number | null;
  /** The answers given so far, when they were read together with the match. */
  answers?: AnswerRow[];
}

export interface AnswerRow {
  position: number;
  rawInput: string;
  normalized: string;
  answerId: string | null;
  tier: Tier;
  delta: number;
  ballAfter: number;
  goal: Goal;
  timedOut: boolean;
  /** Time taken in ms (full answer time for timeouts); leaderboard tie-breaker. */
  answerMs: number;
  /** The tier came from a later verdict (match replayed). */
  byVerdict?: boolean;
}

export interface VarInfo {
  /** decidedAt: ms since epoch; missing means long ago. */
  verdicts: Array<{ questionId: string; normalized: string; verdict: string; decidedAt?: number }>;
  /** The day is aggregated: results are final. */
  dayFinal: boolean;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  clubName: string;
  displayName: string;
  crestId: number | null;
  crestColor: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  avgAnswerMs: number;
}

/** The part of the table the screens show (see public.leaderboard_page). */
export interface LeaderboardPage {
  /** The first `top` rows. */
  top: LeaderboardRow[];
  /** The player's own row, null if they have no finished match in the period. */
  me: LeaderboardRow | null;
  /** The player with neighbours, only when they are outside the top. */
  around: LeaderboardRow[];
  /** Number of clubs in the whole table. */
  total: number;
}

export type MatchUpdate = Pick<MatchRow, "status" | "currentPosition" | "ballPos" | "goalsFor" | "goalsAgainst">;

export interface GameRepo {
  getConfig(): Promise<GameConfig>;
  /** Finished matches between the dates (inclusive, null = no limit), ranked. */
  leaderboard(from: string | null, to: string | null): Promise<LeaderboardRow[]>;
  /**
   * Only the top rows, the player's row and their neighbours. Players in `skip` are left out before ranking.
   * The table may be half a minute old, but never older than `after` (ms since epoch): the end of the player's own match.
   */
  leaderboardPage(from: string | null, to: string | null, userId: string | null, top: number, around: number, skip?: string[], after?: number): Promise<LeaderboardPage>;

  getDay(date: string, locale: string): Promise<DayInfo | null>;
  /** `maxAgeMs`: a list read this recently is good enough. */
  listCandidates(locale: string, maxAgeMs?: number): Promise<QuestionCandidate[]>;
  listActiveCrestIds(): Promise<number[]>;
  getTierInputs(questionIds: string[]): Promise<TierInputRow[]>;
  /** Atomic; false if the day was already prepared. */
  prepareDay(input: {
    date: string;
    locale: string;
    opponent: Opponent;
    source: "manual" | "auto";
    questionIds: string[];
    snapshot: SnapshotRow[];
  }): Promise<boolean>;
  /** The day and the answer list of each of its questions as they are in the database now, never from the cache. */
  readDayForCheck(date: string, locale: string): Promise<{ day: DayInfo; answers: SnapshotAnswer[][] } | null>;
  /** Adds answers to a prepared day; those already on its list stay as they are. */
  addToSnapshot(date: string, locale: string, rows: SnapshotRow[]): Promise<void>;
  getDayQuestion(date: string, locale: string, position: number): Promise<DayQuestion>;
  getSnapshotAnswers(date: string, locale: string, questionId: string): Promise<SnapshotAnswer[]>;
  /** One question outside any daily set (Put do vrha). */
  getQuestion(id: string): Promise<DayQuestion>;
  /** The question's answers as they are now, with everything VAR has added. May be a few minutes old. */
  getLiveAnswers(questionId: string): Promise<SnapshotAnswer[]>;
  /** True if this text was already judged wrong for the question. */
  isJudgedWrong(questionId: string, normalized: string): Promise<boolean>;
  /** Verdicts on these texts of the given questions, and whether the day is final, for VAR. */
  getVarInfo(date: string, locale: string, questionIds: string[], texts: string[]): Promise<VarInfo>;

  getClub(userId: string): Promise<Club | null>;
  /** "name_taken" if another club uses the name (any letter case), "exists" if the user has a club. */
  createClub(club: Club): Promise<"ok" | "name_taken" | "exists">;

  /** Changes the player's own club; "name_taken" if another club uses the name. */
  updateClub(club: Club): Promise<"ok" | "name_taken">;
  /** Tiers of the answers in these matches, by match id. */
  listTiers(matchIds: string[]): Promise<Map<string, Tier[]>>;

  getMatch(userId: string, date: string): Promise<MatchRow | null>;
  /** The player's finished matches from `from` to `to` (inclusive), any order. */
  listFinishedMatches(userId: string, from: string, to: string): Promise<MatchRow[]>;
  /** The player's newest match that is still in progress, from any date. */
  getOpenMatch(userId: string): Promise<MatchRow | null>;
  /** Every match still in progress, for the daily job. */
  listOpenMatches(before: string): Promise<MatchRow[]>;
  /** Creates the match, or returns the existing one for that day. */
  createMatch(userId: string, date: string, locale: string): Promise<MatchRow>;
  getMatchAnswers(matchId: string): Promise<AnswerRow[]>;
  /** Sets the timer only if the match is at `position` and the timer is not running. */
  /** True if this call started the timer (false: already running or the match moved on). */
  startQuestion(matchId: string, position: number, at: number): Promise<boolean>;
  /** Atomic; false if the match moved on in the meantime (double submit). */
  applyAnswers(matchId: string, fromPosition: number, answers: AnswerRow[], match: MatchUpdate): Promise<boolean>;
}

/** The table as if the players in `skip` were not there; shared ranks stay shared. */
export function rankWithout(rows: LeaderboardRow[], skip: string[]): LeaderboardRow[] {
  if (skip.length === 0) return rows;
  const left = rows.filter((r) => !skip.includes(r.userId));
  let rank = 0;
  return left.map((r, i) => {
    if (i === 0 || left[i - 1].rank !== r.rank) rank = i + 1;
    return { ...r, rank };
  });
}

/** Cuts a ranked table the way public.leaderboard_page does. */
export function pageOf(rows: LeaderboardRow[], userId: string | null, top: number, around: number): LeaderboardPage {
  const index = userId ? rows.findIndex((r) => r.userId === userId) : -1;
  return {
    top: rows.slice(0, top),
    me: index >= 0 ? rows[index] : null,
    around: index >= top ? rows.slice(Math.max(top, index - around), index + around + 1) : [],
    total: rows.length,
  };
}
