import "server-only";

import { DEFAULT_CONFIG, type Tier } from "@/domain/config";
import { addDays, localDate, monthRange } from "@/domain/time";
import { monthName } from "@/ui/time";
import { DEMO_QUESTIONS } from "./demoQuestions";
import { MemoryRepo } from "./memoryRepo";
import type { AnswerRow } from "./repo";

/** `npm run proba` (scripts/proba.mjs): made-up players in memory, no database at all. */
export const PROBA = process.env.NODE_ENV === "development" && process.env.PROBA === "1";

export const PROBA_COOKIE = "proba";
export const PROBA_USER = "proba-igrac";
export const PROBA_KINDS = ["nov", "igrac", "pehari"] as const;
export type ProbaKind = (typeof PROBA_KINDS)[number];

const RIVALS = "FK Neretva,Haris B.|NK Sloga,Lejla M.|FK Bosna Ponos,Ivana K.|FK Drina,Amar H.|NK Orlovi,Tarik|FK Vihor,Selma D.|FK Sutjeska 1955,Emir|NK Dinamit,Nina|FK Vrbas,Dario|NK Igman,Adna|FK Una,Mirza K.|FK Lavovi,Petra|NK Kamen,Jasmin|FK Grom,Alma|FK Bistrica,Luka|NK Hum,Sara|FK Tvrđava,Edin|FK Oluja,Maja|NK Most,Kerim|FK Jezero,Ena|FK Planina,Vedad|NK Sokol,Iva|FK Zora,Faris|FK Kula,Hana"
  .split("|")
  .map((r) => r.split(","));

/** Answers that end in this score: what the past matches look like in the cabinet. */
const answersOf = (tiers: Tier[]): AnswerRow[] =>
  tiers.map((tier, position) => ({ position, rawInput: "", normalized: "", answerId: null, tier, delta: 0, ballAfter: 0, goal: null, timedOut: false, answerMs: 9000 }));

function build(kind: ProbaKind): MemoryRepo {
  const repo = new MemoryRepo(
    DEMO_QUESTIONS.map((q, i) => ({
      id: `q${i}`,
      categoryId: i + 1,
      category: q.slug,
      prompt: q.prompt,
      shortLabel: q.shortLabel,
      answers: q.answers.map((a, j) => ({ ...a, id: `q${i}-a${j}` })),
    })),
  );
  const today = localDate(new Date(), DEFAULT_CONFIG.timezone);
  const month = monthRange(today);
  repo.crestIds = Array.from({ length: 40 }, (_, i) => 101 + i);
  repo.config = {
    ...DEFAULT_CONFIG,
    competition: { name: monthName(today), from: month.from, to: month.to, excluded: [] },
  };

  let n = 0;
  const play = (userId: string, date: string, goalsFor: number, goalsAgainst: number, tiers: Tier[] = [1, 2, 0, 1, 2, 3, 0, 1]) => {
    const id = `proslo-${n++}`;
    repo.matches.set(id, { id, userId, date, locale: "bs", status: "finished", currentPosition: 8, ballPos: 0, goalsFor, goalsAgainst, questionStartedAt: null });
    repo.answers.set(id, answersOf(tiers));
  };

  RIVALS.forEach(([name, displayName], i) => {
    const userId = `suparnik-${i}`;
    repo.clubs.set(userId, { userId, name, displayName, crestId: 101 + ((i * 7) % 40), crestColor: i % 8 });
    for (let d = 1; d <= 7; d++) {
      const date = addDays(today, -d);
      const r = (i * 5 + d * 3) % 24;
      play(userId, date, r > i ? 2 : 1, r > i ? 0 : (i + d) % 3);
    }
    // Earlier months, weak enough for the player's cups.
    for (const back of [addDays(month.from, -5), addDays(month.from, -40)]) play(userId, back, i === 0 ? 3 : 1, 1);
  });

  if (kind !== "nov") {
    repo.clubs.set(PROBA_USER, { userId: PROBA_USER, name: "FK Zmajevi", displayName: "Kenan", crestId: 105, crestColor: 1 });
    ([[1, 2, 1], [2, 1, 1], [3, 0, 1], [4, 2, 0], [6, 1, 0]] as const).forEach(([d, a, b]) => play(PROBA_USER, addDays(today, -d), a, b, d === 2 ? [4, 1, 2, 1, 0, 2, 1, 1] : undefined));
  }
  if (kind === "pehari") {
    for (let d = 1; d <= 8; d++) play(PROBA_USER, addDays(month.from, -d), 2, 0, d === 3 ? [1, 2, 3, 1, 2, 1, 1, 2] : undefined);
  }
  return repo;
}

/** On globalThis, so a code change does not end the match being tested. */
const held = globalThis as { probaRepo?: MemoryRepo };

export function probaStart(kind: ProbaKind): void {
  held.probaRepo = build(kind);
}

export function probaRepo(): MemoryRepo {
  held.probaRepo ??= build("igrac");
  return held.probaRepo;
}

export function probaResetToday(userId: string): void {
  const repo = probaRepo();
  const today = localDate(new Date(), DEFAULT_CONFIG.timezone);
  for (const m of [...repo.matches.values()]) if (m.userId === userId && m.date === today) repo.matches.delete(m.id);
}
