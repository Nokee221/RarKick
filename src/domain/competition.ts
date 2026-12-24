/** The prize competition: a table over fixed dates, set in app_config ("competition"). */

export interface Competition {
  name: string;
  /** First and last day that count, "YYYY-MM-DD". */
  from: string;
  to: string;
  /** User ids left out of the table (admins, disqualified players). */
  excluded: string[];
}

export type CompetitionPhase = "before" | "running" | "over";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Reads the stored value; anything incomplete means there is no competition. */
export function parseCompetition(value: unknown): Competition | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name.trim() || !isDate(v.from) || !isDate(v.to) || v.from > v.to) return null;
  const excluded = Array.isArray(v.excluded) ? v.excluded.filter((id): id is string => typeof id === "string") : [];
  return { name: v.name.trim(), from: v.from, to: v.to, excluded };
}

export function competitionPhase(c: Pick<Competition, "from" | "to">, today: string): CompetitionPhase {
  return today < c.from ? "before" : today > c.to ? "over" : "running";
}

/**
 * Tables the player can open, the first one opens by itself. The competition is
 * the month, so while it runs there is only that one table; before the start it
 * is not shown, and afterwards it stays as the final standings.
 */
export function tablePeriods(phase: CompetitionPhase | null): Array<"month" | "all" | "competition"> {
  if (phase === "running") return ["competition"];
  return phase === "over" ? ["month", "competition", "all"] : ["month", "all"];
}

/** One CSV line for Excel (";" as in our regional settings). Names cannot become formulas. */
export function csvLine(cells: Array<string | number>): string {
  return cells
    .map((c) => {
      if (typeof c === "number") return String(c);
      const safe = /^[=+\-@\t\r]/.test(c) ? `'${c}` : c;
      return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    })
    .join(";");
}
