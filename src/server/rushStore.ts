/** Storage of "Put do vrha" runs: Supabase in production, memory for tests and local development. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MatchState } from "@/domain/match";
import type { Club } from "./repo";

/** An answered question of the current match, for the review after it. */
export interface RushGiven {
  shortLabel: string;
  input: string;
  answer: string | null;
}

export interface RushMatch {
  /** 1-based number of the match in the run. */
  no: number;
  questionIds: string[];
  /** Tries used on the running question. */
  tries: number;
  /** The last text that cost a try: the same one again (sent twice on a bad connection) is free. */
  missed?: string;
  state: MatchState;
  given: RushGiven[];
}

export interface RushRun {
  id: string;
  userId: string;
  date: string;
  attempt: number;
  status: "in_progress" | "finished";
  /** Grows with every write; a write with an old number is refused. */
  rev: number;
  wins: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Answers given and their total time in ms, for the tie-breaker. */
  answers: number;
  answerMs: number;
  /** Every question of the run, oldest first. */
  used: string[];
  match: RushMatch;
}

export interface RushRow {
  rank: number;
  userId: string;
  clubName: string;
  displayName: string;
  crestId: number | null;
  crestColor: number;
  wins: number;
  goalDiff: number;
  date: string;
}

/** Only the record and the player's own best run are shown. */
export interface RushRecords {
  record: RushRow | null;
  me: RushRow | null;
}

export interface RushStore {
  getOpenRun(userId: string): Promise<RushRun | null>;
  /** A run of this player, finished or not. */
  getRun(userId: string, id: string): Promise<RushRun | null>;
  /** Ends the open run, if any: leaving the game gives the run up. */
  closeRun(userId: string): Promise<void>;
  countRuns(userId: string, date: string): Promise<number>;
  /** Questions of the player's latest runs, oldest first. */
  recentQuestions(userId: string): Promise<string[]>;
  /** False if that attempt exists or another run is open. */
  createRun(run: RushRun): Promise<boolean>;
  /** Stores the run if its `rev` is still the stored one; the new rev is one higher. */
  saveRun(run: RushRun): Promise<boolean>;
  addMiss(questionId: string, normalized: string, raw: string): Promise<void>;
  records(userId: string | null, skip?: string[]): Promise<RushRecords>;
}

/** Runs whose questions a player should not get again soon. */
const RECENT_RUNS = 30;

const COLUMNS = "id, user_id, date, attempt, status, rev, wins, goals_for, goals_against, answers, answer_ms, used, match";

export class SupabaseRushStore implements RushStore {
  constructor(private readonly db: SupabaseClient) {}

  async getOpenRun(userId: string) {
    return this.toRun(await this.db.from("rush_runs").select(COLUMNS).eq("user_id", userId).eq("status", "in_progress").maybeSingle());
  }

  async getRun(userId: string, id: string) {
    return this.toRun(await this.db.from("rush_runs").select(COLUMNS).eq("user_id", userId).eq("id", id).maybeSingle());
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped row
  private toRun({ data: r, error }: { data: any; error: { message: string } | null }): RushRun | null {
    if (error) throw new Error(error.message);
    if (!r) return null;
    return {
      id: r.id, userId: r.user_id, date: r.date, attempt: r.attempt, status: r.status, rev: r.rev, wins: r.wins,
      goalsFor: r.goals_for, goalsAgainst: r.goals_against, answers: r.answers, answerMs: Number(r.answer_ms), used: r.used, match: r.match as RushMatch,
    } as RushRun;
  }

  async closeRun(userId: string) {
    const { error } = await this.db.from("rush_runs").update({ status: "finished" }).eq("user_id", userId).eq("status", "in_progress");
    if (error) throw new Error(error.message);
  }

  async countRuns(userId: string, date: string) {
    const { count, error } = await this.db.from("rush_runs").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("date", date);
    if (error || count === null) throw new Error(error?.message ?? "rush_runs: no count");
    return count;
  }

  async recentQuestions(userId: string) {
    const { data, error } = await this.db.from("rush_runs").select("used").eq("user_id", userId).order("started_at", { ascending: false }).limit(RECENT_RUNS);
    if (error) throw new Error(error.message);
    return data.reverse().flatMap((r) => r.used as string[]);
  }

  private values(run: RushRun) {
    return {
      status: run.status, wins: run.wins, goals_for: run.goalsFor, goals_against: run.goalsAgainst,
      answers: run.answers, answer_ms: run.answerMs, used: run.used, match: run.match,
    };
  }

  async createRun(run: RushRun) {
    const { error } = await this.db
      .from("rush_runs")
      .insert({ id: run.id, user_id: run.userId, date: run.date, attempt: run.attempt, rev: run.rev, ...this.values(run) });
    if (error && error.code !== "23505") throw new Error(error.message);
    return !error;
  }

  async saveRun(run: RushRun) {
    const { data, error } = await this.db
      .from("rush_runs")
      .update({ ...this.values(run), rev: run.rev + 1, updated_at: new Date().toISOString() })
      .eq("id", run.id)
      .eq("rev", run.rev)
      .eq("status", "in_progress")
      .select("id");
    if (error) throw new Error(error.message);
    return data.length > 0;
  }

  async addMiss(questionId: string, normalized: string, raw: string) {
    const { error } = await this.db.rpc("rush_miss", { p_question: questionId, p_normalized: normalized, p_raw: raw });
    if (error) throw new Error(error.message);
  }

  async records(userId: string | null, skip: string[] = []) {
    const { data, error } = await this.db.rpc("rush_records", { p_user: userId, p_skip: skip });
    if (error) throw new Error(error.message);
    const rows = (data as Array<Record<string, unknown>>).map((r) => ({
      rank: Number(r.pos),
      userId: String(r.user_id),
      clubName: String(r.club_name),
      displayName: String(r.display_name),
      crestId: r.crest_id === null ? null : Number(r.crest_id),
      crestColor: Number(r.crest_color),
      wins: Number(r.wins),
      goalDiff: Number(r.goal_diff),
      date: String(r.date),
    }));
    return { record: rows.find((r) => r.rank === 1) ?? null, me: rows.find((r) => r.userId === userId) ?? null };
  }
}

/** Mirrors the database rules; `clubOf` stands in for the join with clubs. */
export class MemoryRushStore implements RushStore {
  runs: RushRun[] = [];
  misses = new Map<string, number>();

  constructor(private readonly clubOf: (userId: string) => Club | null) {}

  async getOpenRun(userId: string) {
    const run = this.runs.find((r) => r.userId === userId && r.status === "in_progress");
    return run ? structuredClone(run) : null;
  }

  async getRun(userId: string, id: string) {
    const run = this.runs.find((r) => r.userId === userId && r.id === id);
    return run ? structuredClone(run) : null;
  }

  async closeRun(userId: string) {
    for (const r of this.runs) if (r.userId === userId) r.status = "finished";
  }

  async countRuns(userId: string, date: string) {
    return this.runs.filter((r) => r.userId === userId && r.date === date).length;
  }

  async recentQuestions(userId: string) {
    return this.runs.filter((r) => r.userId === userId).slice(-RECENT_RUNS).flatMap((r) => r.used);
  }

  async createRun(run: RushRun) {
    if (this.runs.some((r) => r.userId === run.userId && (r.status === "in_progress" || (r.date === run.date && r.attempt === run.attempt)))) return false;
    this.runs.push(structuredClone(run));
    return true;
  }

  async saveRun(run: RushRun) {
    const i = this.runs.findIndex((r) => r.id === run.id && r.rev === run.rev && r.status === "in_progress");
    if (i < 0) return false;
    this.runs[i] = { ...structuredClone(run), rev: run.rev + 1 };
    return true;
  }

  async addMiss(questionId: string, normalized: string) {
    const key = `${questionId}|${normalized}`;
    this.misses.set(key, (this.misses.get(key) ?? 0) + 1);
  }

  async records(userId: string | null, skip: string[] = []) {
    const key = (r: RushRun) => [-r.wins, r.goalsAgainst - r.goalsFor, -r.goalsFor, r.answerMs / Math.max(1, r.answers)];
    const cmp = (a: RushRun, b: RushRun) => {
      const ka = key(a), kb = key(b);
      const i = ka.findIndex((v, n) => v !== kb[n]);
      return i < 0 ? 0 : ka[i] - kb[i];
    };
    const best = new Map<string, RushRun>();
    for (const r of [...this.runs].filter((x) => x.wins > 0 && !skip.includes(x.userId)).sort(cmp)) if (!best.has(r.userId)) best.set(r.userId, r);
    const rows = [...best.values()].flatMap((r, i) => {
      const club = this.clubOf(r.userId);
      return club
        ? [{ rank: i + 1, userId: r.userId, clubName: club.name, displayName: club.displayName, crestId: club.crestId, crestColor: club.crestColor, wins: r.wins, goalDiff: r.goalsFor - r.goalsAgainst, date: r.date }]
        : [];
    });
    return { record: rows[0] ?? null, me: rows.find((r) => r.userId === userId) ?? null };
  }
}
