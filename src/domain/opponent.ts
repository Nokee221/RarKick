/** The daily AI opponent: only a name, a crest and a colour, fixed by the date. */

import { seedFrom, seededRandom } from "./random";

export const OPPONENT_NAMES = [
  "FK Ponoć", "NK Svitanje", "FK Sumrak", "FK Kometa", "NK Munja", "FK Vihor",
  "FK Planina", "NK Rijeka", "FK Kamen", "FK Hrast", "NK Jelen", "FK Soko",
  "FK Vuk", "NK Orao", "FK Ris", "FK Lisica", "NK Galeb", "FK Bura",
  "FK Jugo", "NK Magla", "FK Bedem", "FK Plamen", "NK Zora", "FK Mjesec",
  "FK Zvijezda", "NK Sjever", "FK Kanjon", "FK Izvor", "NK Dolina", "FK Vrh",
];

export const CREST_COLORS = 8;

export interface Opponent {
  name: string;
  crestId: number | null;
  color: number;
}

export function pickOpponent(date: string, crestIds: number[]): Opponent {
  const random = seededRandom(seedFrom(`opponent:${date}`));
  const name = OPPONENT_NAMES[Math.floor(random() * OPPONENT_NAMES.length)];
  const crestId = crestIds.length ? crestIds[Math.floor(random() * crestIds.length)] : null;
  const color = Math.floor(random() * CREST_COLORS);
  return { name, crestId, color };
}
