/** Whole tables over the Supabase API: used by the backup and by the move to a new database. */
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Account, Database, Row, Target } from "../../src/db/move";
import { BIG, TABLES, pieces, type Piece } from "../../src/db/tables";

const PAGE = 1000;
/** Few at a time: the game runs on the same database. */
const AT_ONCE = 5;

type Reply<T> = PromiseLike<{ data: T; error: { message: string } | null }>;

/** Four tries; every request here can be repeated without harm. */
export async function ask<T>(what: string, request: () => Reply<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await request();
    if (!error) return data;
    if (attempt === 4) throw new Error(`${what}: ${error.message}`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

/** Runs the jobs a few at a time and keeps their order. */
export async function inParallel<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let i = next++; i < items.length; i = next++) out[i] = await run(items[i]);
    }),
  );
  return out;
}

export async function count(db: SupabaseClient, table: string): Promise<number> {
  return ask(table, async () => {
    const { count: n, error } = await db.from(table).select("*", { count: "exact", head: true });
    return { data: n as number, error: error || n === null ? { message: error?.message || "ne mogu prebrojati redove" } : null };
  });
}

async function readPiece(db: SupabaseClient, table: string, piece: Piece): Promise<Row[]> {
  const rows: Row[] = [];
  const order = TABLES[table];
  let after = piece.after;
  for (let from = 0; ; from += PAGE) {
    const page = await ask(table, () => {
      let q = db.from(table).select("*");
      for (const column of order) q = q.order(column);
      if (!BIG.includes(table)) return q.range(from, from + PAGE - 1);
      // Big tables go on from the last row: skipping half a million rows would be slow.
      if (after !== null) q = q.gt(order[0], after);
      if (piece.upTo !== null) q = q.lte(order[0], piece.upTo);
      return q.limit(PAGE);
    });
    const got = (page ?? []) as Row[];
    rows.push(...got);
    if (got.length < PAGE) return rows;
    after = got.at(-1)![order[0]] as string | number;
  }
}

export async function readTable(db: SupabaseClient, table: string): Promise<Row[]> {
  let last = 0;
  if (table === "answer_aliases") {
    const top = await ask(table, () => db.from(table).select("id").order("id", { ascending: false }).limit(1));
    last = Number(top?.[0]?.id ?? 0);
  }
  return (await inParallel(pieces(table, last), (piece) => readPiece(db, table, piece))).flat();
}

const chunks = <T>(rows: T[], size: number): T[][] => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

export function connect(url: string, key: string): SupabaseClient {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function database(url: string, key: string): Database {
  const db = connect(url, key);
  return {
    async columns() {
      const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/`, { headers: { apikey: key } });
      if (!res.ok) throw new Error(`Baza ne odgovara (${res.status}). Provjeri adresu i ključ.`);
      const { definitions } = (await res.json()) as { definitions?: Record<string, { properties: object }> };
      return Object.fromEntries(Object.entries(definitions ?? {}).map(([t, d]) => [t, Object.keys(d.properties)]));
    },
    read: (table) => readTable(db, table),
    async accounts() {
      const all: Account[] = [];
      for (let page = 1; ; page++) {
        const { users } = await ask<{ users: User[] }>("nalozi", () => db.auth.admin.listUsers({ page, perPage: 1000 }));
        all.push(...users.map((u) => ({ id: u.id, email: u.email ?? "", user_metadata: u.user_metadata, role: (u.app_metadata.role as string | undefined) ?? null })));
        if (users.length < 1000) return all;
      }
    },
  };
}

export function target(url: string, key: string): Target {
  const db = connect(url, key);
  return {
    ...database(url, key),
    async upsert(table, k, rows) {
      await inParallel(chunks(rows, 1000), (part) => ask(table, () => db.from(table).upsert(part, { onConflict: k.join(",") })));
    },
    async remove(table, k, rows) {
      if (k.length === 1) await inParallel(chunks(rows, 100), (part) => ask(table, () => db.from(table).delete().in(k[0], part.map((r) => r[k[0]] as string))));
      else await inParallel(rows, (r) => ask(table, () => db.from(table).delete().match(Object.fromEntries(k.map((c) => [c, r[c]])))));
    },
    async createAccount(a) {
      // The same id, so the club stays with its player. Google sign-in finds the account by its confirmed email.
      // Not repeated blindly: a lost reply would make the second try fail, and running the move again settles it.
      const { error } = await db.auth.admin.createUser({ id: a.id, email: a.email, email_confirm: true, user_metadata: a.user_metadata, ...(a.role ? { app_metadata: { role: a.role } } : {}) });
      if (error) throw new Error(`nalog ${a.id}: ${error.message}. Pokreni prenos ponovo, nastavlja gdje je stao.`);
    },
  };
}
