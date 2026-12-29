/** Days without a match: nothing is drawn, nobody can play and no reminder is sent. */

import { addDays } from "./time";

export interface Pause {
  /** First and last day without a match, "YYYY-MM-DD". */
  from: string;
  to: string;
}

/** What the player is told. `now`: today has no match; otherwise the pause begins tomorrow. */
export interface PauseView {
  now: boolean;
  /** Day of the next match. */
  resumes: string;
}

export function isPaused(pause: Pause | null, date: string): boolean {
  return pause !== null && date >= pause.from && date <= pause.to;
}

/** Null unless today or tomorrow is without a match. */
export function pauseView(pause: Pause | null, today: string): PauseView | null {
  if (!pause) return null;
  const now = isPaused(pause, today);
  return now || isPaused(pause, addDays(today, 1)) ? { now, resumes: addDays(pause.to, 1) } : null;
}
