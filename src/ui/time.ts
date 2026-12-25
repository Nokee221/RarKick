/** Date labels and the countdown to the next match (Sarajevo time). */

const TZ = "Europe/Sarajevo";
const DAYS = ["Nedjelja", "Ponedjeljak", "Utorak", "Srijeda", "Četvrtak", "Petak", "Subota"];
const MONTHS_GEN = ["januara", "februara", "marta", "aprila", "maja", "juna", "jula", "augusta", "septembra", "oktobra", "novembra", "decembra"];

const MONTHS = ["Januar", "Februar", "Mart", "April", "Maj", "Juni", "Juli", "August", "Septembar", "Oktobar", "Novembar", "Decembar"];

/** "2026-12-12" → "Decembar" */
export function monthName(date: string): string {
  return MONTHS[Number(date.slice(5, 7)) - 1];
}

/** 1 utakmica, 2–4 utakmice, 5+ utakmica (and 21 utakmica, 22 utakmice…). */
export function matchesWord(n: number): string {
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "utakmice" : "utakmica";
}

/** "2026-12-12" → "Subota, 12. decembra" */
export function dateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${day}, ${d}. ${MONTHS_GEN[m - 1]}`;
}

/** "2027-01-02" → "2.1." */
export function shortDate(date: string): string {
  return `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.`;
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

/** 1 pobjeda, 2–4 pobjede, 5+ pobjeda. */
export function winsWord(n: number): string {
  return matchesWord(n) === "utakmice" ? "pobjede" : "pobjeda";
}

/** 1 bod, 2–4 boda, 5+ bodova. */
export function pointsWord(n: number): string {
  if (n % 10 === 1 && n % 100 !== 11) return "bod";
  return matchesWord(n) === "utakmice" ? "boda" : "bodova";
}

/** Days until the end, counting today. */
export function daysLeft(today: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(today)) / 86_400_000) + 1;
}

export function leftText(days: number): string {
  return days <= 1 ? "zadnji dan" : `još ${days} dana`;
}

/** "2027-02-01" → "1. februara 2027." */
export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d}. ${MONTHS_GEN[m - 1]} ${y}.`;
}
