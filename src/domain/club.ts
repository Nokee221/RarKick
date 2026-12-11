/** Club creation rules: club name and the name shown on the leaderboard. */

import { normalizeAnswer } from "./normalize";

export const CLUB_NAME = { min: 3, max: 24 };
export const DISPLAY_NAME = { min: 2, max: 20 };

// Short, deliberately conservative list. Checked on normalized text, so
// Cyrillic, diacritics and spacing tricks are covered.
const BLOCKED = ["picka", "pizda", "kurac", "kurc", "jebem", "jebi", "jebo", "sranje", "govno", "peder", "kurva", "drolja", "fuck", "shit", "cunt", "nigg", "hitler", "ustas", "cetnik"];

export type ClubFieldError = "too_short" | "too_long" | "invalid_chars" | "not_allowed";

export function cleanName(input: string): string {
  return input.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function validateName(input: string, limits: { min: number; max: number }): ClubFieldError | null {
  const name = cleanName(input);
  if (name.length < limits.min) return "too_short";
  if (name.length > limits.max) return "too_long";
  // Letters (any script), digits, space and a few separators.
  if (!/^[\p{L}\p{N} .'\-]+$/u.test(name)) return "invalid_chars";
  if (!/\p{L}/u.test(name)) return "invalid_chars";
  const compact = normalizeAnswer(name).replace(/ /g, "");
  if (BLOCKED.some((word) => compact.includes(word))) return "not_allowed";
  return null;
}
