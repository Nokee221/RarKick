import type { AnswerDetail, DayView, QuestionListItem, UnrecognizedItem } from "@/server/admin";
import type { QuestionStatus } from "@/domain/admin";
import { ApiError, call } from "../api";

export type { AnswerDetail, DayView, QuestionListItem, UnrecognizedItem };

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

const q = encodeURIComponent;

export const adminApi = {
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
  decide: (input: { questionId: string; normalized: string; verdict: "alias" | "new" | "wrong"; answerId?: string; canonical?: string; tier?: number }) =>
    call<UnrecognizedView>("POST", "/api/admin/unrecognized", input),
};

/** Field messages from the server, or one general message. */
export function adminError(e: unknown): string {
  if (e instanceof ApiError) {
    const fields = (e.details?.fields ?? null) as Record<string, string> | null;
    if (fields) return Object.values(fields).join(" ");
    if (e.code === "forbidden") return "Ovaj nalog nema admin pristup.";
    if (e.code === "unauthorized") return "Nisi prijavljen. Klikni „Demo prijava\" gore desno (lokalno) ili se prijavi u igri.";
    if (e.code === "not_found") return "Ne postoji.";
    if (e.code === "network") return "Nema veze sa serverom.";
  }
  return "Nešto nije u redu na serveru.";
}

export const STATUS_LABEL: Record<QuestionStatus, string> = { draft: "Nacrt", approved: "Odobreno", archived: "Arhivirano" };
