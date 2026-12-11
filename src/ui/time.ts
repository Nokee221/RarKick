/** Date labels and the countdown to the next match (Sarajevo time). */

const TZ = "Europe/Sarajevo";
const DAYS = ["Nedjelja", "Ponedjeljak", "Utorak", "Srijeda", "Četvrtak", "Petak", "Subota"];
const MONTHS_GEN = ["januara", "februara", "marta", "aprila", "maja", "juna", "jula", "augusta", "septembra", "oktobra", "novembra", "decembra"];

/** "2026-12-12" → "SUBOTA, 12. DECEMBRA" */
export function dateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${day}, ${d}. ${MONTHS_GEN[m - 1]}`.toUpperCase();
}

/** Time left until midnight in Sarajevo, as "HH:MM:SS". */
export function untilMidnight(now: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(now))
    .reduce<Record<string, number>>((acc, p) => (p.type === "literal" ? acc : { ...acc, [p.type]: Number(p.value) }), {});
  const left = 24 * 3600 - (parts.hour * 3600 + parts.minute * 60 + parts.second);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}
