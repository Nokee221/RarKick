import type { AnswerDetail, CompetitionTable, DayView, Overview, QuestionListItem, RushAdmin, UnrecognizedItem } from "@/server/admin";
import type { QuestionStatus } from "@/domain/admin";
import type { Stats } from "@/domain/stats";
import { ApiError, call } from "../api";

export type { AnswerDetail, CompetitionTable, DayView, Overview, QuestionListItem, RushAdmin, Stats, UnrecognizedItem };

export interface QuestionDetail {
  id: string;
  prompt: string;
  shortLabel: string;
  categoryId: number;
  status: QuestionStatus;
  source: "manual" | "ai";
  lastUsedOn: string | null;
  totalAnswers: number;
  answers: AnswerDetail[];
}

export interface Category {
  id: number;
  name: string;
}

export interface DaysView {
  today: string;
  days: DayView[];
  manualAhead: number;
  warning?: string | null;
}

export interface UnrecognizedView {
  since: string;
  items: UnrecognizedItem[];
  answers: Record<string, Array<{ id: string; canonical: string }>>;
}

export interface DecisionInput {
  questionId: string;
  normalized: string;
  verdict: "alias" | "new" | "wrong";
  answerId?: string;
  canonical?: string;
  tier?: number;
}

const q = encodeURIComponent;

export const adminApi = {
  overview: () => call<Overview>("GET", "/api/admin/overview"),
  stats: () => call<Stats>("GET", "/api/admin/stats"),
  competition: () => call<CompetitionTable | null>("GET", "/api/admin/competition"),
  questions: (status: string, search: string) =>
    call<{ questions: QuestionListItem[]; categories: Category[] }>("GET", `/api/admin/questions?status=${q(status)}&q=${q(search)}`),
  question: (id: string) => call<QuestionDetail>("GET", `/api/admin/questions/${id}`),
  createQuestion: (input: { categoryId: number; prompt: string; shortLabel: string }) =>
    call<QuestionDetail>("POST", "/api/admin/questions", { ...input, answers: [] }),
  updateQuestion: (id: string, input: Partial<Pick<QuestionDetail, "prompt" | "shortLabel" | "categoryId" | "status">>) =>
    call<QuestionDetail>("PATCH", `/api/admin/questions/${id}`, input),
  addAnswer: (questionId: string, input: { canonical: string; tier: number; aliases: string[] }) =>
    call<QuestionDetail>("POST", `/api/admin/questions/${questionId}/answers`, input),
  updateAnswer: (id: string, input: { canonical?: string; tier?: number; aliases?: string[]; active?: boolean }) =>
    call<QuestionDetail>("PATCH", `/api/admin/answers/${id}`, input),
  days: () => call<DaysView>("GET", "/api/admin/days"),
  saveDay: (date: string, questionIds: string[], published: boolean) =>
    call<DaysView>("PUT", `/api/admin/days/${date}`, { questionIds, published }),
  deleteDay: (date: string) => call<DaysView>("DELETE", `/api/admin/days/${date}`),
  unrecognized: () => call<UnrecognizedView>("GET", "/api/admin/unrecognized"),
  decide: (input: DecisionInput) => call<UnrecognizedView>("POST", "/api/admin/unrecognized", input),
  rush: () => call<RushAdmin>("GET", "/api/admin/rush"),
  rushAct: (input: { action: "addTester"; email: string } | { action: "removeTester"; userId: string } | ({ action: "decide" } & DecisionInput)) =>
    call<RushAdmin>("POST", "/api/admin/rush", input),
};

/** Field messages from the server, or one general message. */
export function adminError(e: unknown): string {
  if (e instanceof ApiError) {
    const fields = (e.details?.fields ?? null) as Record<string, string> | null;
    if (fields) return Object.values(fields).join(" ");
    if (e.code === "forbidden") return "Ovaj nalog nema admin pristup. Ako ti je admin upravo dodijeljen, odjavi se i prijavi ponovo.";
    if (e.code === "unauthorized") return "Nisi prijavljen. Klikni „Demo prijava\" gore desno (lokalno) ili se prijavi u igri.";
    if (e.code === "not_found") return "Ne postoji.";
    if (e.code === "network") return "Nema veze sa serverom.";
  }
  return "Nešto nije u redu na serveru.";
}

export const STATUS_LABEL: Record<QuestionStatus, string> = { draft: "Nacrt", approved: "U igri", archived: "Arhivirano" };
export const STATUS_HINT: Record<QuestionStatus, string> = {
  draft: "Nacrt: igrači ga još ne vide. Dodaj odgovore pa klikni „Pusti u igru\".",
  approved: "U igri: sistem ga može izabrati za neki dan.",
  archived: "Arhivirano: skriveno, nikad se ne bira.",
};

/** Answer tiers as the player sees them in the game. */
export const TIER_NAMES: Record<1 | 2 | 3 | 4, { move: string; delta: string; hint: string }> = {
  4: { move: "Joga bonito", delta: "+3", hint: "svaki od ovih upiše manje od 1 na 200 igrača" },
  3: { move: "Kroz noge", delta: "+2", hint: "svaki od ovih upiše 1–4 od 200 igrača" },
  2: { move: "Pas u noge", delta: "+1", hint: "svaki od ovih upiše 2–8 od 100 igrača" },
  1: { move: "Pročitao te", delta: "−1", hint: "svaki od ovih upiše 8 ili više od 100 igrača" },
};
