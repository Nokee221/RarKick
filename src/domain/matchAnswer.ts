/**
 * Answer recognition: exact alias match first, then a length-dependent
 * tolerance for typos (docs/ARCHITECTURE.md § 4).
 */

import type { Tier } from "./config";
import { normalizeAnswer } from "./normalize";

export interface AnswerDefinition {
  id: string;
  canonical: string;
  /** Alternative spellings. The canonical name is always included automatically. */
  aliases: string[];
  editorialTier: Exclude<Tier, 0>;
}

export interface AnswerIndex {
  answers: AnswerDefinition[];
  /** normalized alias → answer id */
  exact: Map<string, string>;
  /** every normalized alias with its answer id, for fuzzy matching */
  all: Array<{ alias: string; answerId: string }>;
}

export type MatchResult =
  | { matched: true; answerId: string; kind: "exact" | "fuzzy"; distance: number }
  | { matched: false; reason: "empty" | "no_match" | "ambiguous" };

/** Damerau-Levenshtein distance (optimal string alignment variant). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** Typos allowed against an alias of the given (normalized) length. */
export function allowedErrors(aliasLength: number): number {
  if (aliasLength <= 4) return 0;
  if (aliasLength <= 8) return 1;
  return 2;
}

export function buildAnswerIndex(answers: AnswerDefinition[]): AnswerIndex {
  const exact = new Map<string, string>();
  const all: AnswerIndex["all"] = [];

  for (const answer of answers) {
    const spellings = new Set(
      [answer.canonical, ...answer.aliases].map(normalizeAnswer).filter(Boolean),
    );
    for (const alias of spellings) {
      const existing = exact.get(alias);
      if (existing && existing !== answer.id) {
        throw new Error(`Alias "${alias}" belongs to both ${existing} and ${answer.id}`);
      }
      exact.set(alias, answer.id);
      all.push({ alias, answerId: answer.id });
    }
  }
  return { answers, exact, all };
}

/**
 * `blocked`: normalized texts judged wrong for this question (a real word one
 * letter from an answer, like "malina" next to "Maslina"). They never pass as a
 * typo; an exact spelling of an answer still wins.
 */
export function matchAnswer(index: AnswerIndex, input: string, blocked?: ReadonlySet<string>): MatchResult {
  const normalized = normalizeAnswer(input);
  if (!normalized) return { matched: false, reason: "empty" };

  const exactId = index.exact.get(normalized);
  if (exactId) return { matched: true, answerId: exactId, kind: "exact", distance: 0 };
  if (blocked?.has(normalized)) return { matched: false, reason: "no_match" };

  let best = Infinity;
  const bestIds = new Set<string>();

  for (const { alias, answerId } of index.all) {
    const allowed = allowedErrors(alias.length);
    if (allowed === 0 || Math.abs(alias.length - normalized.length) > allowed) continue;
    const distance = editDistance(normalized, alias);
    if (distance > allowed) continue;
    if (distance < best) {
      best = distance;
      bestIds.clear();
      bestIds.add(answerId);
    } else if (distance === best) {
      bestIds.add(answerId);
    }
  }

  if (bestIds.size === 0) return { matched: false, reason: "no_match" };
  if (bestIds.size > 1) return { matched: false, reason: "ambiguous" };
  const [answerId] = bestIds;
  return { matched: true, answerId, kind: "fuzzy", distance: best };
}
