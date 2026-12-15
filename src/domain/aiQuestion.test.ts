import { describe, expect, it } from "vitest";
import { applyReview, batches, categoriesToFill, checkGenerated, MIN_ANSWERS } from "./aiQuestion";

const answers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ canonical: `Odgovor ${i + 1}`, aliases: [`odg${i + 1}`], tier: (i % 4) + 1 }));
const reply = (over: Record<string, unknown> = {}) => ({ prompt: "Navedi rijeku u Evropi", short_label: "Rijeka u Evropi", answers: answers(20), ...over });

describe("checkGenerated", () => {
  it("accepts a well-formed question", () => {
    const c = checkGenerated(reply(), 1, []);
    expect(c.ok && c.question.answers.length).toBe(20);
    expect(c.ok && c.question.prompt).toBe("Navedi rijeku u Evropi");
  });

  it("rejects too few answers, a duplicate question, or a prompt not starting with Navedi", () => {
    expect(checkGenerated(reply({ answers: answers(MIN_ANSWERS - 1) }), 1, [])).toMatchObject({ ok: false });
    expect(checkGenerated(reply(), 1, ["Navedi rijeku u Evropi!"])).toMatchObject({ ok: false, reason: "Isto pitanje već postoji." });
    const examples = { ok: false, reason: "Pitanje daje primjer odgovora." };
    expect(checkGenerated(reply({ prompt: "Navedi sir (npr. kajmak, jogurt)" }), 1, [])).toMatchObject(examples);
    expect(checkGenerated(reply({ prompt: "Navedi planine kao što su Alpi" }), 1, [])).toMatchObject(examples);
    expect(checkGenerated(reply({ prompt: "Koja je najduža rijeka?" }), 1, [])).toMatchObject({ ok: false });
    expect(checkGenerated("nešto drugo", 1, [])).toMatchObject({ ok: false });
  });

  it("drops bad and repeated answers and aliases two answers share", () => {
    const list = [
      ...answers(18),
      { canonical: "Dunav", aliases: ["danube", "zajednicki"], tier: 2 },
      { canonical: "Sava", aliases: ["zajednicki"], tier: 2 },
      { canonical: "DUNAV", aliases: [], tier: 1 },
      { canonical: "", aliases: [], tier: 2 },
      { canonical: "Drina", aliases: [], tier: 9 },
    ];
    const c = checkGenerated(reply({ answers: list }), 1, []);
    if (!c.ok) throw new Error(c.reason);
    expect(c.question.answers.map((a) => a.canonical).slice(18)).toEqual(["Dunav", "Sava"]);
    expect(c.question.answers[18].aliases).toEqual(["danube"]);
    expect(c.question.answers[19].aliases).toEqual([]);
  });
});

describe("applyReview", () => {
  const q = (() => {
    const c = checkGenerated(reply(), 1, []);
    if (!c.ok) throw new Error(c.reason);
    return c.question;
  })();

  it("drops the answers the review calls wrong", () => {
    const r = applyReview(q, { question_ok: true, wrong_answers: [1, 2], note: "" });
    expect(r.ok && r.question.answers.map((a) => a.canonical).slice(0, 2)).toEqual(["Odgovor 3", "Odgovor 4"]);
  });

  it("fails when the review rejects the question, leaves too few, or is malformed", () => {
    expect(applyReview(q, { question_ok: false, wrong_answers: [], note: "Dvosmisleno." })).toMatchObject({ ok: false });
    expect(applyReview(q, { question_ok: true, wrong_answers: [1, 2, 3, 4, 5, 6], note: "" })).toMatchObject({ ok: false });
    expect(applyReview(q, null)).toMatchObject({ ok: false });
  });
});

describe("categoriesToFill", () => {
  it("counts approved questions usable by the cutoff, emptiest first", () => {
    const cats = [{ id: 1, name: "A" }, { id: 2, name: "B" }, { id: 3, name: "C" }];
    const qs = [
      { categoryId: 1, status: "approved", lastUsedOn: null },
      { categoryId: 1, status: "approved", lastUsedOn: "2026-12-10" }, // used too recently
      { categoryId: 2, status: "draft", lastUsedOn: null },
      { categoryId: 3, status: "approved", lastUsedOn: "2026-01-01" },
      { categoryId: 3, status: "approved", lastUsedOn: null },
    ];
    expect(categoriesToFill(cats, qs, "2026-10-15", 2)).toEqual([
      { id: 2, name: "B", stock: 0 },
      { id: 1, name: "A", stock: 1 },
    ]);
  });
});

describe("batches", () => {
  it("groups up to the size, never the same category twice in a batch", () => {
    const q = [1, 2, 3, 4, 5, 1, 2, 2].map((id) => ({ id }));
    expect(batches(q, 4).map((b) => b.map((x) => x.id))).toEqual([[1, 2, 3, 4], [5, 1, 2], [2]]);
  });
});
