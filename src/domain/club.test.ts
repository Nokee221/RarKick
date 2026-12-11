import { describe, expect, it } from "vitest";
import { CLUB_NAME, DISPLAY_NAME, cleanName, validateName } from "./club";

describe("validateName", () => {
  it.each(["FK Zmajevi", "NK Vjetrenjača", "ФК Звијезда", "Amar H.", "O'Neill-ovi 1990"])("accepts %s", (name) => {
    expect(validateName(name, CLUB_NAME)).toBeNull();
  });

  it("checks length after trimming", () => {
    expect(validateName("  FK  ", CLUB_NAME)).toBe("too_short");
    expect(validateName("x".repeat(25), CLUB_NAME)).toBe("too_long");
    expect(validateName("Al", DISPLAY_NAME)).toBeNull();
  });

  it("rejects symbols and names without letters", () => {
    expect(validateName("FK <script>", CLUB_NAME)).toBe("invalid_chars");
    expect(validateName("12345", CLUB_NAME)).toBe("invalid_chars");
    expect(validateName("FK 😀", CLUB_NAME)).toBe("invalid_chars");
  });

  it("blocks offensive words, also in Cyrillic and with spacing tricks", () => {
    expect(validateName("FK Kurac", CLUB_NAME)).toBe("not_allowed");
    expect(validateName("ФК Курац", CLUB_NAME)).toBe("not_allowed");
    expect(validateName("FK P i z d a", CLUB_NAME)).toBe("not_allowed");
  });

  it("collapses repeated spaces", () => {
    expect(cleanName("  FK   Zmajevi ")).toBe("FK Zmajevi");
  });
});
