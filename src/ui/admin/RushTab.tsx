"use client";

import { useEffect, useState } from "react";
import { Help, input, Notice, primary } from "./Admin";
import { adminApi, adminError, type RushAdmin } from "./adminApi";
import { Item } from "./Unrecognized";

type Act = (input: Parameters<typeof adminApi.rushAct>[0]) => Promise<boolean>;

export function RushTab() {
  const [data, setData] = useState<RushAdmin | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    adminApi.rush().then(setData, (e) => setError(adminError(e)));
  }, []);
  if (!data) return error ? <Notice>{error}</Notice> : <p className="m-0 text-sm text-text-3">Učitavam…</p>;
  return (
    <RushView
      data={data}
      error={error}
      act={(input) =>
        adminApi.rushAct(input).then(
          (d) => (setData(d), setError(""), true),
          (e) => (setError(adminError(e)), false),
        )
      }
    />
  );
}

export function RushView({ data, error, act }: { data: RushAdmin; error: string; act: Act }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      {!data.ready && <Notice kind="warn">SQL skripta za ovaj mod još nije pokrenuta, pa testeri i provjera odgovora još ne rade.</Notice>}
      <Notice>{error}</Notice>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card flex flex-col gap-1.5 p-5">
          <span className="text-[13px] text-text-2">Ko može igrati</span>
          <span className="font-display text-[34px] leading-none font-bold">{data.open ? "Svi igrači" : data.testers.length ? "Samo testeri" : "Niko"}</span>
          <span className="text-[13px] text-text-3">{data.open ? "Mod je otvoren." : "Mod je zatvoren za ostale igrače."}</span>
        </div>
        <div className="card flex flex-col gap-1.5 p-5">
          <span className="text-[13px] text-text-2">Pitanja u modu</span>
          <span className="font-display text-[34px] leading-none font-bold tabular-nums">{data.questions}</span>
          <span className="text-[13px] text-text-3">
            Sva pitanja u igri osim današnjih i sutrašnjih · pokušaja dnevno: {data.runsPerDay}
          </span>
        </div>
      </div>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="m-0 text-[17px] font-semibold">Testeri</h2>
        <p className="m-0 text-sm text-text-2">Igraju Put do vrha i El Clasico i dok su zatvoreni. Tester se prvo mora bar jednom prijaviti u igru i napraviti klub. Modovi mu se pojave za najviše minutu.</p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void act({ action: "addTester", email })
              .then((ok) => ok && setEmail(""))
              .finally(() => setBusy(false));
          }}
        >
          <input className={`${input} flex-1 basis-60`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email s kojim se prijavljuje" aria-label="Email testera" />
          <button type="submit" className={primary} disabled={busy || !data.ready}>
            {busy ? "Dodajem…" : "Dodaj testera"}
          </button>
        </form>
        {data.testers.length === 0 && <p className="m-0 text-sm text-text-3">Još nema testera.</p>}
        {data.testers.map((t) => (
          <div key={t.userId} className="flex items-center gap-3 border-t border-white/8 pt-3 text-sm">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{t.club ?? "Još nema klub"}</span>
              <span className="truncate text-xs text-text-3">{t.email}</span>
            </span>
            <button type="button" className="h-9 px-2 text-sm font-semibold text-danger" onClick={() => void act({ action: "removeTester", userId: t.userId })}>
              Ukloni
            </button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[17px] font-semibold">Nepriznati odgovori</h2>
        <Help>
          Odgovori koje lista nije prepoznala, najčešći prvi. Ovo nema veze s VAR-om: ne troši kredit i ne mijenja već odigrane rezultate. Šta priznaš, ulazi na listu i važi od sljedeće
          utakmice. Ako ih je puno, reci Claudeu „pregledaj Put do vrha“ i pregledaće ih sve odjednom.
        </Help>
        {data.misses.items.length === 0 && <p className="m-0 rounded-xl border border-line p-4 text-sm text-text-3">Ništa ne čeka provjeru.</p>}
        {data.misses.items.map((m) => (
          <Item
            key={m.questionId + m.normalized}
            item={m}
            answers={data.misses.answers[m.questionId] ?? []}
            meta={`upisano ${m.count}×`}
            wrongHint="Ne ulazi na listu i ne pojavljuje se više ovdje."
            onDecide={(d) => act({ action: "decide", ...d }).then(() => undefined)}
          />
        ))}
      </section>
    </div>
  );
}
