import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "./normalize";

describe("normalizeAnswer", () => {
  it.each([
    ["Beč", "bec"],
    ["BEČ", "bec"],
    ["bec", "bec"],
    ["Беч", "bec"],
    ["  Sarajevo!  ", "sarajevo"],
    ["Šri   Lanka", "sri lanka"],
    ["Đakovo", "djakovo"],
    ["Ćevapčići", "cevapcici"],
    ["Žabljak", "zabljak"],
    ["Džeko", "dzeko"],
    ["Љубљана", "ljubljana"],
    ["Њујорк", "njujork"],
    ["Џибути", "dzibuti"],
    ["Ђурђевак", "djurdjevak"],
    ["Ћуприја", "cuprija"],
    ["Zürich", "zurich"],
    ["Côte d'Ivoire", "cote d ivoire"],
    ["Marko-Aurelije", "marko aurelije"],
    ["R2-D2", "r2 d2"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeAnswer(input)).toBe(expected);
  });

  it("returns an empty string for empty or symbol-only input", () => {
    expect(normalizeAnswer("")).toBe("");
    expect(normalizeAnswer("   ")).toBe("");
    expect(normalizeAnswer("?!.")).toBe("");
  });

  it("is idempotent", () => {
    for (const input of ["Беч", "Šri Lanka", "Côte d'Ivoire", "Ćevapi"]) {
      const once = normalizeAnswer(input);
      expect(normalizeAnswer(once)).toBe(once);
    }
  });
});
