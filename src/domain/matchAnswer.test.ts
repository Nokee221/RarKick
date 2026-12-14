import { describe, expect, it } from "vitest";
import {
  allowedErrors,
  buildAnswerIndex,
  editDistance,
  matchAnswer,
  type AnswerDefinition,
} from "./matchAnswer";

const asia: AnswerDefinition[] = [
  { id: "china", canonical: "Kina", aliases: ["China"], editorialTier: 1 },
  { id: "iraq", canonical: "Irak", aliases: [], editorialTier: 2 },
  { id: "iran", canonical: "Iran", aliases: [], editorialTier: 2 },
  { id: "bhutan", canonical: "Butan", aliases: ["Bhutan"], editorialTier: 4 },
  { id: "kazakhstan", canonical: "Kazahstan", aliases: [], editorialTier: 3 },
  { id: "sri-lanka", canonical: "Šri Lanka", aliases: ["Sri Lanka"], editorialTier: 4 },
  { id: "south-korea", canonical: "Južna Koreja", aliases: ["Koreja"], editorialTier: 2 },
  { id: "north-korea", canonical: "Sjeverna Koreja", aliases: [], editorialTier: 2 },
];
const asiaIndex = buildAnswerIndex(asia);

const worldCup = buildAnswerIndex([
  { id: "england", canonical: "Engleska", aliases: [], editorialTier: 4 },
  { id: "germany", canonical: "Njemačka", aliases: ["Nemačka", "Germany"], editorialTier: 1 },
]);

const countries = buildAnswerIndex([
  { id: "austria", canonical: "Austrija", aliases: [], editorialTier: 2 },
  { id: "australia", canonical: "Australija", aliases: [], editorialTier: 2 },
]);

const cities = buildAnswerIndex([
  { id: "barcelona", canonical: "Barcelona", aliases: [], editorialTier: 1 },
  { id: "sarajevo", canonical: "Sarajevo", aliases: ["Sarajeva", "u Sarajevu"], editorialTier: 1 },
]);

describe("editDistance", () => {
  it.each([
    ["kitten", "sitting", 3],
    ["irak", "iran", 1],
    ["barselona", "barcelona", 1],
    ["butna", "butan", 1], // transposition counts as one error
    ["", "abc", 3],
    ["same", "same", 0],
  ])("%s ↔ %s = %i", (a, b, expected) => {
    expect(editDistance(a, b)).toBe(expected);
  });
});

describe("allowedErrors", () => {
  it.each([
    [3, 0],
    [4, 0],
    [5, 1],
    [8, 1],
    [9, 2],
    [20, 2],
  ])("length %i → %i", (length, expected) => {
    expect(allowedErrors(length)).toBe(expected);
  });
});

describe("matchAnswer", () => {
  it("matches canonical names and aliases exactly, after normalization", () => {
    expect(matchAnswer(asiaIndex, "Butan")).toMatchObject({ matched: true, answerId: "bhutan", kind: "exact" });
    expect(matchAnswer(asiaIndex, "BHUTAN")).toMatchObject({ answerId: "bhutan", kind: "exact" });
    expect(matchAnswer(asiaIndex, "Бутан")).toMatchObject({ answerId: "bhutan", kind: "exact" });
    expect(matchAnswer(asiaIndex, "sri lanka")).toMatchObject({ answerId: "sri-lanka", kind: "exact" });
    expect(matchAnswer(cities, "u Sarajevu")).toMatchObject({ answerId: "sarajevo", kind: "exact" });
  });

  it("tolerates one typo in 5–8 letter answers", () => {
    expect(matchAnswer(asiaIndex, "Butna")).toMatchObject({ answerId: "bhutan", kind: "fuzzy", distance: 1 });
    expect(matchAnswer(worldCup, "Engelska")).toMatchObject({ answerId: "england", kind: "fuzzy" });
  });

  it("tolerates two typos in answers of 9 or more letters", () => {
    expect(matchAnswer(cities, "barselona")).toMatchObject({ answerId: "barcelona", kind: "fuzzy" });
    expect(matchAnswer(asiaIndex, "kazahastan")).toMatchObject({ answerId: "kazakhstan", kind: "fuzzy" });
    expect(matchAnswer(asiaIndex, "kazakstann")).toMatchObject({ answerId: "kazakhstan", kind: "fuzzy", distance: 2 });
  });

  it("allows no typos in answers of up to 4 letters", () => {
    expect(matchAnswer(asiaIndex, "Kinna")).toEqual({ matched: false, reason: "no_match" });
    expect(matchAnswer(asiaIndex, "Irap")).toEqual({ matched: false, reason: "no_match" });
  });

  it("keeps similar but different answers apart", () => {
    expect(matchAnswer(asiaIndex, "Irak")).toMatchObject({ answerId: "iraq" });
    expect(matchAnswer(asiaIndex, "Iran")).toMatchObject({ answerId: "iran" });
    expect(matchAnswer(countries, "Austrija")).toMatchObject({ answerId: "austria" });
    expect(matchAnswer(countries, "Australija")).toMatchObject({ answerId: "australia" });
    // "Austalija" is one typo from Australija and two from Austrija (8 letters → 1 allowed).
    expect(matchAnswer(countries, "Austalija")).toMatchObject({ answerId: "australia" });
  });

  it("refuses an input that is equally close to two different answers", () => {
    const index = buildAnswerIndex([
      { id: "a", canonical: "Marina", aliases: [], editorialTier: 2 },
      { id: "b", canonical: "Martina", aliases: [], editorialTier: 2 },
    ]);
    // "Marrina": one edit from both.
    expect(matchAnswer(index, "Marrina")).toEqual({ matched: false, reason: "ambiguous" });
  });

  it("prefers the closest answer when one is clearly closer", () => {
    const index = buildAnswerIndex([
      { id: "slovenia", canonical: "Slovenija", aliases: [], editorialTier: 2 },
      { id: "slovakia", canonical: "Slovačka", aliases: [], editorialTier: 2 },
    ]);
    expect(matchAnswer(index, "Slovenia")).toMatchObject({ answerId: "slovenia", distance: 1 });
  });

  it("reports empty input and unknown answers", () => {
    expect(matchAnswer(asiaIndex, "   ")).toEqual({ matched: false, reason: "empty" });
    expect(matchAnswer(asiaIndex, "Italija")).toEqual({ matched: false, reason: "no_match" });
  });
});

describe("buildAnswerIndex", () => {
  it("rejects one alias pointing at two different answers", () => {
    expect(() =>
      buildAnswerIndex([
        { id: "a", canonical: "Koreja", aliases: [], editorialTier: 2 },
        { id: "b", canonical: "Južna Koreja", aliases: ["Koreja"], editorialTier: 2 },
      ]),
    ).toThrow(/koreja/);
  });

  it("ignores duplicate spellings of the same answer", () => {
    const index = buildAnswerIndex([{ id: "x", canonical: "Beč", aliases: ["Bec", "BEČ"], editorialTier: 1 }]);
    expect(index.all).toHaveLength(1);
  });
});

describe("blocked texts", () => {
  const trees = buildAnswerIndex([{ id: "olive", canonical: "Maslina", aliases: [], editorialTier: 3 }]);

  it("does not accept a text judged wrong as a typo", () => {
    expect(matchAnswer(trees, "malina")).toMatchObject({ matched: true, kind: "fuzzy" });
    expect(matchAnswer(trees, "Malina", new Set(["malina"]))).toEqual({ matched: false, reason: "no_match" });
  });

  it("still accepts the exact spelling and other typos", () => {
    const blocked = new Set(["malina", "maslina"]);
    expect(matchAnswer(trees, "Maslina", blocked)).toMatchObject({ matched: true, kind: "exact" });
    expect(matchAnswer(trees, "maslna", blocked)).toMatchObject({ matched: true, kind: "fuzzy" });
  });
});
