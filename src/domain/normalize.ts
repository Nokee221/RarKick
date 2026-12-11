/**
 * Answer normalization.
 *
 * Every player input and every stored alias goes through the same function,
 * so "Беч", "BEČ!" and "bec" all compare equal. The output contains only
 * a–z, 0–9 and single spaces, which makes the function idempotent.
 */

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "dj", е: "e", ж: "z", з: "z",
  и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m", н: "n", њ: "nj", о: "o",
  п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u", ф: "f", х: "h", ц: "c",
  ч: "c", џ: "dz", ш: "s",
};

const LATIN_DIACRITICS: Array<[RegExp, string]> = [
  [/dž/g, "dz"],
  [/[čć]/g, "c"],
  [/š/g, "s"],
  [/ž/g, "z"],
  [/đ/g, "dj"],
];

export function normalizeAnswer(input: string): string {
  let text = input.toLowerCase();

  text = Array.from(text, (ch) => CYRILLIC_TO_LATIN[ch] ?? ch).join("");

  for (const [pattern, replacement] of LATIN_DIACRITICS) {
    text = text.replace(pattern, replacement);
  }

  // Remaining accents from other languages (é, ü, ñ …).
  text = text.normalize("NFD").replace(/[̀-ͯ]/g, "");

  return text
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
