/** Visual constants from docs/UI_UX.md ("stadion noću"). */

import type { Tier } from "@/domain/config";

export const CREST_PALETTE: Array<[label: string, hex: string]> = [
  ["Crvena", "#C8322B"],
  ["Bordo", "#7A1E35"],
  ["Narandžasta", "#E06A1B"],
  ["Zlatna", "#D9A100"],
  ["Nebeska", "#3A8FD1"],
  ["Plava", "#1F4E9C"],
  ["Ljubičasta", "#6B3FA0"],
  ["Antracit", "#2B2F33"],
];

/** Placeholder crest shapes (viewBox 0 0 44 52) until the ComfyUI set arrives. */
export const CREST_SHAPES: Array<[label: string, path: string]> = [
  ["Štit", "M22 2 L40 8 V26 C40 38 32 46 22 50 C12 46 4 38 4 26 V8 Z"],
  ["Krug", "M22 7 A20 20 0 1 1 21.99 7 Z"],
  ["Ravni štit", "M5 4 H39 V30 L22 50 L5 30 Z"],
  ["Šesterokut", "M22 2 L41 13 V39 L22 50 L3 39 V13 Z"],
];

/** Placeholder crests are seeded first (ids 1–4), so the id picks the shape. */
export function crestShape(crestId: number | null): string {
  const i = crestId ? (crestId - 1) % CREST_SHAPES.length : 0;
  return CREST_SHAPES[i][1];
}

export function crestColor(color: number): string {
  return CREST_PALETTE[color]?.[1] ?? CREST_PALETTE[0][1];
}

export interface TierStyle {
  /** Football-slang name of the move, shown on the badge. */
  move: string;
  /** Rarity of the answer, shown in smaller text. */
  label: string;
  /** Rarity explained for "Kako se igra". */
  hint: string;
  bg: string;
  fg: string;
  square: string;
  emoji: string;
}

export const TIER_STYLES: Record<Tier, TierStyle> = {
  4: { move: "Joga bonito", label: "Vrlo rijedak", hint: "manje od 0,5 % igrača", bg: "rgba(155,120,220,0.2)", fg: "#C9B4F2", square: "#8B5FD0", emoji: "🟪" },
  3: { move: "Kroz noge", label: "Rijedak", hint: "0,5–2 % igrača", bg: "rgba(58,143,209,0.2)", fg: "#9CCBF2", square: "#3A8FD1", emoji: "🟦" },
  2: { move: "Pas u noge", label: "Srednji", hint: "2–8 % igrača", bg: "rgba(63,191,110,0.18)", fg: "#8FE0AB", square: "#3FBF6E", emoji: "🟩" },
  1: { move: "Pročitao te", label: "Čest", hint: "8 % igrača i više", bg: "rgba(255,255,255,0.08)", fg: "#C7D3CB", square: "#4A5E51", emoji: "⬜" },
  0: { move: "Kiks", label: "Netačno", hint: "netačno, neprepoznato ili isteklo vrijeme", bg: "rgba(229,83,75,0.2)", fg: "#FF9C94", square: "#E5534B", emoji: "🟥" },
};

/** VAR: an unrecognized answer waiting for (or after) a check. */
export const VAR_STYLES = {
  pending: { badge: "VAR", note: "Na VAR provjeri", bg: "rgba(231,200,115,0.18)", fg: "#E7C873", square: "#B8962E", emoji: "🟨" },
  accepted: { badge: "VAR ✓", note: "Priznato nakon VAR provjere", bg: "rgba(63,191,110,0.18)", fg: "#8FE0AB" },
  rejected: { badge: "VAR ✗", note: "VAR: nije priznato", bg: "rgba(229,83,75,0.2)", fg: "#FF9C94" },
  closed: { badge: "VAR", note: "VAR: bez promjene, dan je zatvoren", bg: "rgba(255,255,255,0.08)", fg: "#C7D3CB" },
} as const;

/** Square colour and share emoji of one answer; a pending VAR answer is shown apart from a Kiks. */
export function answerSquare(h: { tier: Tier; var: keyof typeof VAR_STYLES | null }): { square: string; emoji: string } {
  if (h.var === "pending") return VAR_STYLES.pending;
  return TIER_STYLES[h.tier];
}

export const TIER_DELTAS: Record<Tier, number> = { 4: 3, 3: 2, 2: 1, 1: -1, 0: -2 };

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

export const OUTCOME = {
  win: { label: "Pobjeda", fg: "#8FE0AB", bg: "rgba(63,191,110,0.18)" },
  draw: { label: "Remi", fg: "#E7C873", bg: "rgba(231,200,115,0.16)" },
  loss: { label: "Poraz", fg: "#FF9C94", bg: "rgba(229,83,75,0.2)" },
} as const;

/** "FK Zmajevi" → "ZMAJEVI" for the scoreboard. */
export function shortClub(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length > 1 && /^(fk|nk|hsk|sk|ok)$/i.test(parts[0])) parts.shift();
  return parts.join(" ").toUpperCase();
}
