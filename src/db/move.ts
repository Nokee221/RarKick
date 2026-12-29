/**
 * Moves the game to a new database (docs/PRELAZAK.md): makes the target's tables equal to the
 * source's, row by row. Running it again only sends what has changed since.
 */
import { TABLES } from "./tables";

export type Row = Record<string, unknown>;

/** Test results stay behind: the new database starts with an empty table of players. */
export const LEFT_BEHIND = ["matches", "match_answers", "answer_reports", "rush_runs", "duels"];

/** Parents before children. */
export const MOVED = Object.keys(TABLES).filter((t) => !LEFT_BEHIND.includes(t));

export interface Account {
  id: string;
  email: string;
  user_metadata: Record<string, unknown>;
  /** From app_metadata; the rest of it belongs to Supabase. */
  role: string | null;
}

export interface Database {
  columns(): Promise<Record<string, string[]>>;
  read(table: string): Promise<Row[]>;
  accounts(): Promise<Account[]>;
}

export interface Target extends Database {
  upsert(table: string, key: string[], rows: Row[]): Promise<void>;
  remove(table: string, key: string[], rows: Row[]): Promise<void>;
  createAccount(a: Account): Promise<void>;
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Row)[k])])) : v;
const same = (row: Row) => JSON.stringify(sorted(row));
const keyOf = (table: string, row: Row) => JSON.stringify(TABLES[table].map((c) => row[c]));

/** What the target must send and delete to become the source. */
export function difference(table: string, from: Row[], to: Row[]): { send: Row[]; drop: Row[] } {
  const have = new Map(to.map((r) => [keyOf(table, r), r]));
  const send: Row[] = [];
  for (const row of from) {
    const key = keyOf(table, row);
    const old = have.get(key);
    if (!old || same(old) !== same(row)) send.push(row);
    have.delete(key);
  }
  return { send, drop: [...have.values()] };
}

/** Both databases must have exactly the game's tables with the same columns: anything else is a wrong address. */
export async function checkStructure(source: Database, target: Database): Promise<void> {
  const [a, b] = await Promise.all([source.columns(), target.columns()]);
  const ours = Object.keys(TABLES).sort().join();
  if (Object.keys(b).sort().join() !== ours) throw new Error("STANI: nova baza nema tačno tabele igre. Je li prva skripta pokrenuta i je li adresa prava?");
  if (Object.keys(a).sort().join() !== ours) throw new Error("STANI: stara baza nema tačno tabele igre.");
  for (const t of Object.keys(TABLES)) if ([...a[t]].sort().join() !== [...b[t]].sort().join()) throw new Error(`STANI: tabela ${t} nema iste kolone u obje baze.`);
}

/** Once takmicenje.sql has run the new database is in use: another move would delete its new players' rows. */
export async function checkNotFinished(target: Database): Promise<void> {
  if ((await target.read("app_config")).some((r) => r.key === "competition")) throw new Error("STANI: nova baza je već završena (takmičenje je uključeno). Prenos bi obrisao ono što je u njoj novo.");
}

export interface TableReport {
  table: string;
  rows: number;
  sent: number;
  dropped: number;
}

/** A key without full rights reads empty tables and no error: that must never pass for an empty game. */
async function checkReadable(source: Database): Promise<void> {
  for (const table of ["app_config", "categories", "clubs"]) if (!(await source.read(table)).length) throw new Error(`STANI: iz stare baze ne mogu pročitati tabelu ${table}. Provjeri SUPABASE_SECRET_KEY u .env.local.`);
}

/** Accounts first: clubs and reminders belong to them. Returns how many were new. */
export async function moveAccounts(source: Database, target: Target): Promise<{ total: number; created: number }> {
  const [from, to] = await Promise.all([source.accounts(), target.accounts()]);
  const there = new Map(to.map((a) => [a.id, a]));
  const mails = new Map(to.map((a) => [a.email.toLowerCase(), a.id]));
  const clash = from.filter((a) => !there.has(a.id) && mails.has(a.email.toLowerCase()));
  if (clash.length) throw new Error(`STANI: ${clash.length} igrača se već prijavilo u novu bazu prije prenosa. U novoj bazi obriši te naloge (Authentication → Users) pa ponovi. ID: ${clash.map((a) => mails.get(a.email.toLowerCase())).join(", ")}`);
  const missing = from.filter((a) => !there.has(a.id));
  for (const a of missing) await target.createAccount(a);
  return { total: from.length, created: missing.length };
}

export async function moveTables(source: Database, target: Target, log: (r: TableReport) => void = () => undefined): Promise<TableReport[]> {
  await checkReadable(source);
  // Rows that are gone from the source go first, children before parents: their unique values may be in use again.
  const plans = new Map<string, { rows: number; send: Row[]; drop: Row[] }>();
  for (const table of MOVED) {
    const [from, to] = await Promise.all([source.read(table), target.read(table)]);
    plans.set(table, { rows: from.length, ...difference(table, from, to) });
  }
  for (const table of [...MOVED].reverse()) await target.remove(table, TABLES[table], plans.get(table)!.drop);
  const report: TableReport[] = [];
  for (const table of MOVED) {
    const { rows, send, drop } = plans.get(table)!;
    await target.upsert(table, TABLES[table], send);
    report.push({ table, rows, sent: send.length, dropped: drop.length });
    log(report.at(-1)!);
  }
  return report;
}

/** Reads both again and names every table that is not the same. */
export async function compare(source: Database, target: Database): Promise<{ problems: string[]; rows: number }> {
  await checkReadable(source);
  const problems: string[] = [];
  let rows = 0;
  for (const table of MOVED) {
    const [from, to] = await Promise.all([source.read(table), target.read(table)]);
    const { send, drop } = difference(table, from, to);
    rows += from.length;
    if (send.length || drop.length) problems.push(`${table}: ${send.length} redova fali ili je drugačije, ${drop.length} viška`);
  }
  const [a, b] = await Promise.all([source.accounts(), target.accounts()]);
  const there = new Map(b.map((x) => [x.id, x]));
  const wrong = a.filter((x) => there.get(x.id)?.email.toLowerCase() !== x.email.toLowerCase() || there.get(x.id)?.role !== x.role).length;
  if (wrong) problems.push(`nalozi: ${wrong} fali ili je drugačije`);
  return { problems, rows };
}
