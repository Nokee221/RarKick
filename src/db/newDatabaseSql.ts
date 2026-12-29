/** The scripts the owner pastes into the SQL Editor when the game moves to a new database. */

export const APP_URL = "https://dnevniderbi.com";

/** `read` gives a file under supabase/. */
export function scripts(read: (path: string) => string, migrations: string[], cronSecret: string): Record<string, string> {
  if (!/^[\w.~+/=-]+$/.test(cronSecret)) throw new Error("CRON_SECRET ima neobične znakove.");
  const jobs = read("schedule.sql").replace("select vault.create_secret('<APP_URL>'", `select vault.create_secret('${APP_URL}'`).replace("select vault.create_secret('<CRON_SECRET>'", `select vault.create_secret('${cronSecret}'`);
  const join = (...paths: string[]) => paths.map((p) => `-- ===== ${p}\n${read(p).trim()}\n`).join("\n");
  return {
    "1-NOVA-struktura.sql": join("prelazak/pocetak.sql", ...migrations.map((m) => `migrations/${m}`), "prelazak/kraj-strukture.sql"),
    "2-STARA-zaustavi-poslove.sql": join("prelazak/stara-zaustavi.sql"),
    "3-NOVA-zavrsi.sql": join("prelazak/zavrsi.sql", "takmicenje.sql", "provjera-prije-takmicenja.sql"),
    "4-NOVA-poslovi.sql": `${join("prelazak/poslovi-provjera.sql")}\n${jobs}\n\nselect jobname, schedule, active from cron.job order by jobname;\n`,
  };
}
