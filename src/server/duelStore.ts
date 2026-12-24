/** Storage of "El Clasico" duels: Supabase in production, memory for tests and local development. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DuelState } from "@/domain/duel";

export interface StoredDuel {
  state: DuelState;
  /** Grows with every write; a write with an old number is refused. */
  rev: number;
  /** Last sign of life of host and guest (ms). */
  seen: [number, number];
}

export interface DuelStore {
  get(code: string): Promise<StoredDuel | null>;
  /** False if the code is taken. */
  create(state: DuelState): Promise<boolean>;
  save(state: DuelState, rev: number): Promise<boolean>;
  touch(code: string, side: 0 | 1, now: number): Promise<void>;
  /** Questions of the player's latest duels, so they do not come back soon. */
  recentQuestions(userId: string): Promise<string[]>;
  /** An answer the list did not know, for the review in the admin. */
  addMiss(questionId: string, normalized: string, raw: string): Promise<void>;
}

const RECENT_DUELS = 8;
/** Duels are only needed while they are played; older ones are removed when a new one is made. */
const KEEP_DAYS = 1;

export class SupabaseDuelStore implements DuelStore {
  constructor(private readonly db: SupabaseClient) {}

  async get(code: string): Promise<StoredDuel | null> {
    const { data: r, error } = await this.db.from("duels").select("state, rev, host_seen, guest_seen").eq("code", code).maybeSingle();
    if (error) throw new Error(error.message);
    return r ? { state: r.state as DuelState, rev: r.rev, seen: [Date.parse(r.host_seen), Date.parse(r.guest_seen)] } : null;
  }

  async create(state: DuelState) {
    const at = new Date(state.since).toISOString();
    const [{ error }, old] = await Promise.all([
      this.db.from("duels").insert({ code: state.code, host: state.players[0], state, host_seen: at, guest_seen: at }),
      this.db.from("duels").delete().lt("created_at", new Date(state.since - KEEP_DAYS * 86_400_000).toISOString()),
    ]);
    // Tidying up may fail: the next duel tries again.
    if (old.error) console.error("el clasico, stari dueli:", old.error.message);
    if (error && error.code !== "23505") throw new Error(error.message);
    return !error;
  }

  async save(state: DuelState, rev: number) {
    const { data, error } = await this.db.from("duels").update({ state, guest: state.players[1], rev: rev + 1 }).eq("code", state.code).eq("rev", rev).select("code");
    if (error) throw new Error(error.message);
    return data.length > 0;
  }

  async touch(code: string, side: 0 | 1, now: number) {
    const { error } = await this.db.from("duels").update({ [side === 0 ? "host_seen" : "guest_seen"]: new Date(now).toISOString() }).eq("code", code);
    if (error) throw new Error(error.message);
  }

  async recentQuestions(userId: string) {
    const mine = (column: "host" | "guest") => this.db.from("duels").select("used:state->used, created_at").eq(column, userId).order("created_at", { ascending: false }).limit(RECENT_DUELS);
    const [host, guest] = await Promise.all([mine("host"), mine("guest")]);
    if (host.error || guest.error) throw new Error((host.error ?? guest.error)!.message);
    return [...host.data, ...guest.data].flatMap((r) => (r.used as unknown as string[]) ?? []);
  }

  async addMiss(questionId: string, normalized: string, raw: string) {
    const { error } = await this.db.rpc("rush_miss", { p_question: questionId, p_normalized: normalized, p_raw: raw });
    if (error) throw new Error(error.message);
  }
}

export class MemoryDuelStore implements DuelStore {
  private duels = new Map<string, StoredDuel>();
  misses: string[] = [];

  async get(code: string) {
    const d = this.duels.get(code);
    return d ? structuredClone(d) : null;
  }

  async create(state: DuelState) {
    if (this.duels.has(state.code)) return false;
    this.duels.set(state.code, { state, rev: 0, seen: [state.since, state.since] });
    return true;
  }

  async save(state: DuelState, rev: number) {
    const d = this.duels.get(state.code);
    if (!d || d.rev !== rev) return false;
    this.duels.set(state.code, { ...d, state, rev: rev + 1 });
    return true;
  }

  async touch(code: string, side: 0 | 1, now: number) {
    const d = this.duels.get(code);
    if (d) d.seen[side] = Math.max(d.seen[side], now);
  }

  async recentQuestions(userId: string) {
    return [...this.duels.values()].filter((d) => d.state.players.includes(userId)).slice(-RECENT_DUELS).flatMap((d) => d.state.used);
  }

  async addMiss(questionId: string, normalized: string) {
    this.misses.push(`${questionId}|${normalized}`);
  }
}
