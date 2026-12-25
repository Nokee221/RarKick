/** "Vitrina": cups, medals and badges, worked out from the matches a player has finished. */

import { matchOutcome } from "./match";
import type { Tier } from "./config";
import { addDays } from "./time";

export type TrophyId = "mjesec" | "top3" | "sezona" | "niz5" | "pobjede10" | "niz20" | "rijedak" | "bez-greske" | "kralj";
export type TrophyKind = "kup" | "medalja" | "posebno";

export interface Trophy {
  id: TrophyId;
  kind: TrophyKind;
  /** Day it was won (for a cup: the first day after the month or season), null while it is locked. */
  wonOn: string | null;
  /** How far the player is; null when there is nothing to count. */
  progress: { now: number; goal: number } | null;
}

export interface PlayedMatch {
  date: string;
  goalsFor: number;
  goalsAgainst: number;
  tiers: Tier[];
}

/** The player's place in a table that is closed. `endedOn`: its last day. */
export interface FinalPlace {
  span: "month" | "year";
  endedOn: string;
  rank: number;
}

const WINS_MEDAL = 10;
const WINS_KING = 30;

export function trophies(played: PlayedMatch[], places: FinalPlace[], today: string): Trophy[] {
  const matches = [...played].sort((a, b) => a.date.localeCompare(b.date));
  const wins = matches.filter((m) => matchOutcome(m).outcome === "win");
  const clean = (m: PlayedMatch) => m.tiers.filter((t) => t > 0).length;

  const cup = (id: TrophyId, span: FinalPlace["span"], rank: number): Trophy => {
    const ends = places.filter((p) => p.span === span && p.rank <= rank).map((p) => p.endedOn).sort();
    return { id, kind: "kup", wonOn: ends.length ? addDays(ends[0], 1) : null, progress: null };
  };
  const counted = (id: TrophyId, kind: TrophyKind, goal: number, now: number, wonOn: string | null | undefined): Trophy => ({
    id,
    kind,
    wonOn: wonOn ?? null,
    progress: { now: wonOn ? goal : Math.min(now, goal), goal },
  });

  // Days played one after another: when each length was first reached, and how long the current run is.
  const reached = new Map<number, string>();
  let run = 0;
  let last = "";
  for (const m of matches) {
    run = last && addDays(last, 1) === m.date ? run + 1 : 1;
    last = m.date;
    if (!reached.has(run)) reached.set(run, m.date);
  }
  const running = last && last >= addDays(today, -1) ? run : 0;

  return [
    cup("mjesec", "month", 1),
    cup("top3", "month", 3),
    cup("sezona", "year", 1),
    counted("niz5", "medalja", 5, running, reached.get(5)),
    counted("pobjede10", "medalja", WINS_MEDAL, wins.length, wins[WINS_MEDAL - 1]?.date),
    counted("niz20", "medalja", 20, running, reached.get(20)),
    { id: "rijedak", kind: "posebno", wonOn: matches.find((m) => m.tiers.includes(4))?.date ?? null, progress: null },
    counted("bez-greske", "posebno", 8, Math.max(0, ...matches.map(clean)), matches.find((m) => m.tiers.length >= 8 && clean(m) === m.tiers.length)?.date),
    counted("kralj", "posebno", WINS_KING, wins.length, wins[WINS_KING - 1]?.date),
  ];
}
