import { describe, expect, it } from "vitest";
import { requireEnv } from "./env";

describe("requireEnv", () => {
  it("returns the trimmed value", () => {
    expect(requireEnv("A", { A: "  x  " })).toBe("x");
  });

  it("throws for missing or blank values, naming the variable", () => {
    expect(() => requireEnv("A", {})).toThrow(/A/);
    expect(() => requireEnv("A", { A: "   " })).toThrow(/\.env\.example/);
  });
});
