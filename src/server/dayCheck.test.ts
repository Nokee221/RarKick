import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/domain/config";
import { checkDay, checkMessage } from "./dayCheck";
import { ensureDay } from "./game";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";

const DAY = "2027-01-02";
const KEY = `${DAY}:bs`;
const question = (n: number): SeedQuestion => ({
  id: `q${n}`,
  categoryId: n,
  category: `Oblast ${n}`,
  prompt: `Pitanje ${n}`,
  answers: ["jabuka", "kruska", "sljiva", "tresnja"].map((a, i) => ({ id: `q${n}-${i}`, canonical: `${a} ${n}`, aliases: [`${a} broj ${n}`], editorialTier: (i + 1) as 1 | 2 | 3 | 4 })),
});
const check = (repo: MemoryRepo) => checkDay(repo, DAY, DEFAULT_CONFIG);

let repo: MemoryRepo;
beforeEach(async () => {
  repo = new MemoryRepo(Array.from({ length: 8 }, (_, i) => question(i + 1)));
  await ensureDay(repo, DAY);
});

describe("checkDay", () => {
  it("finds nothing wrong with a freshly drawn day, and changes nothing", async () => {
    const before = structuredClone(repo.snapshots.get(KEY));
    expect(await check(repo)).toEqual({ date: DAY, repaired: [], problems: [] });
    expect(repo.snapshots.get(KEY)).toEqual(before);
  });

  it("leaves a day alone that is not drawn yet", async () => {
    expect(await checkDay(repo, "2027-01-03", DEFAULT_CONFIG)).toBeNull();
  });

  it("fills the list of a question that was swapped into a drawn day (2.1.2027)", async () => {
    repo.questions.set("novo", { ...question(9), id: "novo" });
    const day = repo.days.get(KEY)!;
    day.questionIds[5] = "novo";
    expect(await repo.getSnapshotAnswers(DAY, "bs", "novo")).toHaveLength(0);

    expect(await check(repo)).toEqual({ date: DAY, repaired: [6], problems: [] });
    const filled = await repo.getSnapshotAnswers(DAY, "bs", "novo");
    expect(filled.map((a) => a.tier)).toEqual([1, 2, 3, 4]);
    expect(await check(repo)).toEqual({ date: DAY, repaired: [], problems: [] });
  });

  it("does not touch a list that misses only a few answers", async () => {
    const id = repo.days.get(KEY)!.questionIds[0];
    repo.snapshots.set(KEY, repo.snapshots.get(KEY)!.filter((s) => s.answerId !== `${id}-3`));
    expect((await check(repo))!.repaired).toEqual([]);
    expect(await repo.getSnapshotAnswers(DAY, "bs", id)).toHaveLength(3);
  });

  it("keeps the tiers of the answers that are already on a thin list", async () => {
    const id = repo.days.get(KEY)!.questionIds[0];
    repo.snapshots.set(KEY, repo.snapshots.get(KEY)!.filter((s) => s.questionId !== id || s.answerId === `${id}-0`).map((s) => (s.answerId === `${id}-0` ? { ...s, tier: 3 as const } : s)));
    expect((await check(repo))!.repaired).toEqual([1]);
    expect((await repo.getSnapshotAnswers(DAY, "bs", id)).find((a) => a.answerId === `${id}-0`)!.tier).toBe(3);
  });

  it("reports what it cannot repair", async () => {
    const day = repo.days.get(KEY)!;
    repo.questions.get(day.questionIds[1])!.answers[1].aliases = [repo.questions.get(day.questionIds[1])!.answers[0].canonical];
    repo.questions.get(day.questionIds[2])!.answers = [];
    repo.snapshots.set(KEY, repo.snapshots.get(KEY)!.filter((s) => s.questionId !== day.questionIds[2]));
    day.questionIds.pop();
    expect((await check(repo))!.problems).toEqual(["broj pitanja je 7, a treba 8", "pitanje 2 ima isti naziv kod dva odgovora", "pitanje 3 nema nijedan odgovor"]);
  });
});

describe("checkMessage", () => {
  it("is empty when all is in order, otherwise one line with the date", () => {
    expect(checkMessage([{ date: DAY, repaired: [], problems: [] }])).toBeNull();
    expect(checkMessage([{ date: DAY, repaired: [1, 6], problems: ["pitanje 2 nema nijedan odgovor"] }])).toBe(
      "Utakmica 2.1: dopunjen spisak odgovora za pitanje 1, 6; pitanje 2 nema nijedan odgovor.",
    );
  });
});
