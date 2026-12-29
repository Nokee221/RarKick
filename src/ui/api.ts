/** Browser-side calls to the game API. */

import type { AnswerResultView, MatchView } from "@/server/game";
import type { LeaderboardView, Period } from "@/server/leaderboard";
import type { Club } from "@/server/repo";
import type { ClubView } from "@/server/trophies";
import type { Opponent } from "@/domain/opponent";
import type { PauseView } from "@/domain/pause";
import type { RushAnswerView, RushHome, RushView } from "@/server/rush";
import type { RushRow } from "@/server/rushStore";

export interface TodayView {
  date: string;
  opponent: Opponent;
  /** Today or tomorrow is without a match. */
  pause?: PauseView | null;
  club: Club | null;
  match: MatchView | null;
  crestIds: number[];
  rules: { questions: number; answerSeconds: number };
  season: { month: string; competition?: string | null; rank: number | null; points: number; played: number; totalClubs: number } | null;
  /** The prize competition, when one is set. `excluded`: this player is not in its table. */
  competition?: { name: string; from: string; to: string; excluded: boolean } | null;
  /** Last days' results, oldest first; null = no match that day. */
  form: Array<"win" | "draw" | "loss" | null>;
  /** The "Put do vrha" mode, null while it is closed. */
  rush?: { record: RushRow | null } | null;
  /** "El Clasico", only sent to players it is open to. */
  duel?: true;
  /** Only sent to admins: shows the way to /admin (which checks again by itself). */
  admin?: true;
  signedIn: boolean;
  suggestedName: string | null;
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly details: Record<string, unknown> | null,
  ) {
    super(code);
  }
}

/** Server clock minus browser clock, in ms (0 unless the browser is clearly off). */
let clockOffset = 0;

export function serverNow(): number {
  return Date.now() + clockOffset;
}

export async function call<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, timeoutMs?: number): Promise<T> {
  const sent = Date.now();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError("network", 0, null);
  }
  const received = Date.now();
  const serverDate = Date.parse(res.headers.get("Date") ?? "");
  if (!Number.isNaN(serverDate)) {
    // The Date header has 1 s resolution: only correct clearly wrong clocks.
    const offset = serverDate + 500 - (sent + received) / 2;
    clockOffset = Math.abs(offset) > 2000 ? offset : 0;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "server_error", res.status, data.details ?? null);
  return data as T;
}

/** Reading is safe to repeat: a request stuck on a weak connection is given up and sent again. */
async function read<T>(path: string): Promise<T> {
  try {
    return await call<T>("GET", path, undefined, 6_000);
  } catch (e) {
    if (!(e instanceof ApiError) || e.code !== "network") throw e;
    return call<T>("GET", path, undefined, 15_000);
  }
}

/**
 * Match moves the server recognises when they arrive twice: a request stuck on a
 * weak connection is given up and sent again, so the player is not left waiting.
 */
async function sure<T>(path: string, body?: unknown): Promise<T> {
  for (const ms of [4_000, 6_000]) {
    try {
      return await call<T>("POST", path, body, ms);
    } catch (e) {
      // "conflict": the first copy is just being written.
      if (!(e instanceof ApiError) || !["network", "conflict"].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return call<T>("POST", path, body, 10_000);
}

export const api = {
  today: () => read<TodayView>("/api/day"),
  createClub: (input: { name: string; displayName: string; crestId: number | null; crestColor: number }) =>
    call<Club>("POST", "/api/club", input),
  club: () => read<ClubView>("/api/club"),
  updateClub: (input: { name: string; displayName: string; crestId: number | null; crestColor: number }) => call<Club>("PUT", "/api/club", input),
  start: () => sure<MatchView>("/api/match/start"),
  next: () => sure<MatchView>("/api/match/next"),
  current: () => read<MatchView>("/api/match/current"),
  answer: (position: number, answer: string) => sure<AnswerResultView>("/api/match/answer", { position, answer }),
  leaderboard: (period: Period) => read<LeaderboardView>(`/api/leaderboard?period=${period}`),
  rush: () => read<RushHome>("/api/rush"),
  rushStart: () => call<RushView>("POST", "/api/rush/start"),
  rushNext: (run: string) => sure<RushView>("/api/rush/next", { run }),
  rushCurrent: (run: string) => sure<RushView>("/api/rush/current", { run }),
  rushAnswer: (run: string, position: number, answer: string) => sure<RushAnswerView>("/api/rush/answer", { run, position, answer }),
  demoLogin: () => call<{ ok: true }>("POST", "/api/dev/login"),
  demoReset: () => call<{ ok: true }>("POST", "/api/dev/reset"),
  logout: () => call<{ ok: true }>("POST", "/api/auth/logout"),
};

const MESSAGES: Record<string, string> = {
  network: "Nema veze sa serverom. Provjeri internet i pokušaj ponovo.",
  unauthorized: "Prijava je istekla. Prijavi se ponovo.",
  name_taken: "Taj naziv kluba je zauzet. Izaberi drugi.",
  club_exists: "Već imaš klub.",
  already_played: "Današnja utakmica je već odigrana.",
  no_runs_left: "Potrošio si današnje pokušaje. Novi stižu u ponoć.",
  duel_full: "U ovoj utakmici već igraju dvojica.",
  conflict: "Igra je otvorena na još jednom mjestu. Pokušaj ponovo.",
  day_unavailable: "Današnja utakmica još nije spremna. Pokušaj malo kasnije.",
  server_error: "Nešto nije u redu na serveru. Pokušaj ponovo.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? MESSAGES.server_error;
  return MESSAGES.server_error;
}
