import { describe, expect, it } from "vitest";
import { analyzeAudit, applyAuditToDraft, auditMessage, codeIssues, looksLikeCaseForm, type AuditQuestion } from "./audit";

const q: AuditQuestion = {
  id: "q1",
  category: "Geografija",
  prompt: "Navedi rijeku koja teče kroz BiH",
  answers: [
    { id: "a1", canonical: "Drina", aliases: [], tier: 1 },
    { id: "a2", canonical: "Neretva", aliases: [], tier: 1 },
    { id: "a3", canonical: "Sutjeska", aliases: [], tier: 4 },
  ],
};

describe("question audit", () => {
  it("hides the current tiers from the model", () => {
    const m = auditMessage(q);
    expect(m).toContain("1. Drina");
    expect(m).not.toMatch(/tier|Čest|Vrlo/);
  });

  it("finds short lists and repeated answers", () => {
    const issues = codeIssues({ ...q, answers: [...q.answers, { id: "a4", canonical: "drina", aliases: [], tier: 2 }] });
    expect(issues.some((i) => i.includes("najmanje"))).toBe(true);
    expect(issues.some((i) => i.includes("isti odgovor"))).toBe(true);
  });

  it("turns estimated shares into tier changes", () => {
    const f = analyzeAudit(q, { shares: [{ n: 1, percent: 30 }, { n: 2, percent: 3 }, { n: 3, percent: 1 }], players: [], missing: [], wrong: [] })!;
    expect(f.tierChanges).toEqual([
      { canonical: "Neretva", from: 1, to: 2, percent: 3 },
      { canonical: "Sutjeska", from: 4, to: 3, percent: 1 },
    ]);
    expect(f.sharesSum).toBe(34);
  });

  it("runs the invented players through answer recognition", () => {
    const f = analyzeAudit(q, {
      shares: [],
      players: [
        { text: "drina", means: 1 },
        { text: "Neretav", means: 2 },
        { text: "Rijeka Drinaa", means: 1 },
        { text: "Drima", means: 0 },
        { text: "Una", means: -1 },
      ],
      missing: [{ canonical: "Una", aliases: ["una"], percent: 9 }, { canonical: "Drina", aliases: [], percent: 1 }],
      wrong: [{ n: 3, why: "test" }, { n: 9, why: "nema" }],
      decoys: ["Drima", "Drina", "Dunav"],
    })!;
    expect(f.decoys).toEqual([{ text: "Drima", got: "Drina" }]);
    expect(f.misses).toEqual([{ text: "Rijeka Drinaa", expected: "Drina", got: null }]);
    expect(f.falseHits).toEqual([{ text: "Drima", got: "Drina" }]);
    expect(f.missing).toEqual([{ canonical: "Una", aliases: ["una"], percent: 9, tier: 1 }]);
    expect(f.wrong).toEqual([{ canonical: "Sutjeska", why: "test" }]);
  });

  it("rejects an invalid reply", () => {
    expect(analyzeAudit(q, null)).toBeNull();
    expect(analyzeAudit(q, { shares: [] })).toBeNull();
  });
});

describe("audit of a new question", () => {
  const draft = [
    { canonical: "Drina", aliases: [], tier: 4 as const },
    { canonical: "Neretva", aliases: [], tier: 4 as const },
    { canonical: "Tiberije", aliases: [], tier: 3 as const },
    { canonical: "Maslina", aliases: [], tier: 3 as const },
    { canonical: "Dunav", aliases: [], tier: 2 as const },
  ];
  const findings = {
    questionId: "",
    codeIssues: [],
    tierChanges: [{ canonical: "Drina", from: 4 as const, to: 1 as const, percent: 30 }],
    misses: [{ text: "Neretav x", expected: "Neretva", got: null }],
    falseHits: [{ text: "malina", got: "Maslina" }],
    decoys: [{ text: "Tiberija", got: "Tiberije" }, { text: "Drima", got: "Drina" }],
    missing: [{ canonical: "Una", aliases: ["una"], percent: 9, tier: 1 as const }, { canonical: "Hamlet (1948)", aliases: [], percent: 0.1, tier: 4 as const }],
    wrong: [{ canonical: "Dunav", why: "ne teče kroz BiH" }],
    sharesSum: 0,
  };

  it("sets tiers, drops wrong answers, adds aliases and missing answers", () => {
    const r = applyAuditToDraft(draft, findings, (a) => a);
    expect(r.answers.find((a) => a.canonical === "Drina")!.tier).toBe(1);
    expect(r.answers.some((a) => a.canonical === "Dunav")).toBe(false);
    expect(r.answers.find((a) => a.canonical === "Neretva")!.aliases).toEqual(["neretav x"]);
    expect(r.answers.map((a) => a.canonical)).toEqual(expect.arrayContaining(["Una", "Hamlet"]));
  });

  it("blocks wrong look-alikes but never a case form of an answer", () => {
    const r = applyAuditToDraft(draft, findings, (a) => a);
    expect(r.blocked.sort()).toEqual(["drima", "malina"]);
  });

  it("recognizes case forms", () => {
    expect(looksLikeCaseForm("Tiberija", "Tiberije")).toBe(true);
    expect(looksLikeCaseForm("Komoda", "Komod")).toBe(true);
    expect(looksLikeCaseForm("malina", "maslina")).toBe(false);
  });
});
