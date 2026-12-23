"use client";

import { useCallback, useEffect, useState } from "react";
import { ACTIVE_DAYS, MIN_ANSWERS } from "@/domain/stats";
import { Competition } from "./Competition";
import { input, Notice, secondary } from "./Admin";
import { adminApi, adminError, type Stats as StatsData } from "./adminApi";

/** "2026-12-18" → "18.12." */
const short = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Checked for color blindness on the card background; every color also has its label beside it. */
const TIERS = [
  { label: "Promašaj ili isteklo", points: "−2", color: "#D9534B" },
  { label: "Pročitao te", points: "−1", color: "#B8902A" },
  { label: "Pas u noge", points: "+1", color: "#3A82C9" },
  { label: "Kroz noge", points: "+2", color: "#2FA45C" },
  { label: "Joga bonito", points: "+3", color: "#9A6BE0" },
];

export function Stats() {
  const [data, setData] = useState<StatsData | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    adminApi.stats().then(
      (s) => (setData(s), setError("")),
      (e) => setError(adminError(e)),
    );
  }, []);
  useEffect(load, [load]);

  if (error) return <Notice>{error}</Notice>;
  if (!data) return <p className="m-0 text-sm text-text-3">Učitavam…</p>;
  return (
    <div className="flex flex-col gap-4">
      <StatsView data={data} onRefresh={load} />
      <Competition />
    </div>
  );
}

export function StatsView({ data, onRefresh }: { data: StatsData; onRefresh?: () => void }) {
  const p = data.players;
  const yesterday = data.perDay.at(-2)?.matches;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-[15px] font-semibold text-text-2">Igrali danas</h2>
            <p className="m-0 flex flex-wrap items-baseline gap-x-3">
              <span className="font-display text-[64px] leading-none font-bold">{p.today}</span>
              {yesterday !== undefined && <span className="text-sm text-text-2">do sada · jučer cijeli dan {yesterday}</span>}
            </p>
          </div>
          <button type="button" className={secondary} onClick={onRefresh}>
            Osvježi
          </button>
        </div>
        <PerDay days={data.perDay} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Od prijave do redovnog igrača">
          <Funnel
            steps={[
              ["Registrovani", p.registered],
              ["Napravili klub", p.withClub],
              ["Odigrali bar jednu", p.played],
              ["Igrali 2 ili više dana", p.returning],
              [`Aktivni zadnjih ${ACTIVE_DAYS} dana`, p.active],
            ]}
          />
          <p className="m-0 border-t border-white/8 pt-3 text-sm text-text-2">
            Obavještenja je uključilo <b className="text-white">{p.push}</b> igrača ({pct(p.push, p.registered)}%).
          </p>
        </Card>
        <Card title="Kako odgovaraju" note={`${data.answers.total.toLocaleString("de-DE")} odgovora`}>
          <Tiers tiers={data.answers.tiers} correctPct={data.answers.correctPct} timedOutPct={data.answers.timedOutPct} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Pogođeno po kategorijama" note="najteže prvo">
          {data.categories.length === 0 && <Empty />}
          <div className="flex flex-col gap-2.5">
            {data.categories.map((c) => (
              <Row key={c.name} label={c.name} value={c.correctPct} right={`${c.correctPct}%`} title={`${c.name}: pogođeno ${c.correctPct}% od ${c.answers} odgovora`} />
            ))}
          </div>
        </Card>
        <QuestionList hardest={data.hardest} easiest={data.easiest} />
      </div>

      <Players list={data.list} />
    </div>
  );
}

function Card({ title, note, children }: { title?: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="card flex min-w-0 flex-col gap-4 p-5">
      {title && (
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="m-0 text-[17px] font-semibold">{title}</h2>
          {note && <span className="flex-none text-[13px] text-text-3">{note}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

function Empty() {
  return <p className="m-0 text-sm text-text-3">Još nema podataka.</p>;
}

/** A labelled horizontal bar, value in percent. */
function Row({ label, value, right, title }: { label: string; value: number; right: string; title: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_1fr_2.75rem] items-center gap-3 text-sm" title={title}>
      <span className="truncate text-text-2">{label}</span>
      <span className="h-2 rounded-r bg-white/6">
        <span className="block h-full rounded-r bg-[#2FA45C]" style={{ width: `${value}%` }} />
      </span>
      <span className="text-right font-semibold tabular-nums">{right}</span>
    </div>
  );
}

/** Each step as a bar of its share, so the biggest drop is easy to see. */
function Funnel({ steps }: { steps: Array<[string, number]> }) {
  const of = steps[0][1];
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {steps.map(([label, value]) => (
        <li key={label} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-text-2">{label}</span>
            <span className="tabular-nums">
              <b className="text-base">{value}</b> <span className="inline-block w-11 text-right text-text-3">{pct(value, of)}%</span>
            </span>
          </span>
          <span className="h-2 rounded-r bg-white/6">
            <span className="block h-full rounded-r bg-[#3A82C9]" style={{ width: `${pct(value, of)}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Columns with one readout line above them: it shows the day under the pointer or finger, otherwise the best day. */
function PerDay({ days }: { days: StatsData["perDay"] }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (days.length === 0) return <Empty />;
  const max = Math.max(1, ...days.map((d) => d.matches));
  const best = days.findIndex((d) => d.matches === max);
  const shown = days[picked ?? Math.max(0, best)];
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm text-text-2" aria-live="polite">
        {picked === null ? "Najbolji dan" : "Dan"} {short(shown.date)}: <b className="text-white tabular-nums">{shown.matches}</b> {shown.matches === 1 ? "igrač" : "igrača"}
      </p>
      <div className="flex h-36 border-b border-white/15" onPointerLeave={() => setPicked(null)}>
        {days.map((d, i) => (
          <button
            key={d.date}
            type="button"
            aria-label={`${short(d.date)}: ${d.matches}`}
            onPointerEnter={() => setPicked(i)}
            onFocus={() => setPicked(i)}
            onBlur={() => setPicked(null)}
            className="flex min-w-0 flex-1 items-end justify-center px-px"
          >
            <span
              className={`w-full max-w-6 rounded-t transition-colors ${picked === i || (picked === null && i === days.length - 1) ? "bg-accent" : "bg-accent/45"}`}
              style={{ height: `${(d.matches / max) * 100}%`, minHeight: d.matches > 0 ? 3 : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="flex text-[11px] text-text-3 tabular-nums" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.date} className={`flex min-w-0 flex-1 whitespace-nowrap ${i === days.length - 1 ? "justify-end font-semibold text-white sm:justify-center" : (days.length - 1 - i) % 3 ? "invisible" : "justify-center"}`}>
            {i === days.length - 1 ? "danas" : short(d.date)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Tiers({ tiers, correctPct, timedOutPct }: { tiers: number[]; correctPct: number; timedOutPct: number }) {
  const total = tiers.reduce((a, b) => a + b, 0);
  if (total === 0) return <Empty />;
  return (
    <>
      <p className="m-0 flex items-baseline gap-2.5">
        <span className="font-display text-[44px] leading-none font-bold">{correctPct}%</span>
        <span className="text-sm text-text-2">pogođeno, a na {timedOutPct}% pitanja isteklo je vrijeme</span>
      </p>
      <div className="flex h-5 gap-0.5" aria-hidden="true">
        {TIERS.map((t, i) => tiers[i] > 0 && <span key={t.label} className="first:rounded-l last:rounded-r" style={{ flex: `${tiers[i]} 0 0`, background: t.color }} />)}
      </div>
      <ul className="m-0 flex list-none flex-col p-0 text-sm">
        {[...TIERS.keys()].reverse().map((i) => (
          <li key={i} className="grid grid-cols-[0.75rem_2rem_1fr_auto_2.75rem] items-center gap-2 border-t border-white/8 py-2 tabular-nums first:border-t-0">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: TIERS[i].color }} />
            <span className="font-semibold">{TIERS[i].points}</span>
            <span className="text-text-2">{TIERS[i].label}</span>
            <span className="text-text-3">{tiers[i].toLocaleString("de-DE")}</span>
            <span className="text-right font-semibold">{pct(tiers[i], total)}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Pills<T extends string>({ options, value, onChange }: { options: ReadonlyArray<readonly [T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 self-start rounded-xl bg-black/20 p-1">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={`h-9 rounded-lg px-3 text-[13px] font-semibold ${value === id ? "bg-white/14 text-white" : "text-text-3 hover:text-white"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function QuestionList({ hardest, easiest }: { hardest: StatsData["hardest"]; easiest: StatsData["easiest"] }) {
  const [which, setWhich] = useState<"hard" | "easy">("hard");
  const rows = which === "hard" ? hardest : easiest;
  return (
    <Card title="Pitanja" note={`od ${MIN_ANSWERS} odgovora naviše`}>
      <Pills options={[["hard", "Najteža"], ["easy", "Najlakša"]]} value={which} onChange={setWhich} />
      {rows.length === 0 && <p className="m-0 text-sm text-text-3">Još nema dovoljno odgovora.</p>}
      <div className="flex flex-col">
        {rows.map((q) => (
          <div key={q.prompt} className="flex items-center gap-4 border-t border-white/8 py-3 text-sm first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block leading-snug">{q.prompt}</span>
              <span className="text-[13px] text-text-3">
                {q.category} · {q.answers} odgovora
              </span>
            </span>
            <span className="flex-none font-display text-2xl font-bold tabular-nums">{q.correctPct}%</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

const FILTERS = [
  ["all", "Svi"],
  ["active", "Aktivni"],
  ["notToday", "Danas nisu"],
] as const;

const PAGE = 25;

function Players({ list }: { list: StatsData["list"] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const inFilter = (id: typeof filter) => list.filter((p) => (id === "active" ? p.active : id === "notToday" ? !p.playedToday : true));
  const found = inFilter(filter).filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const cols = "grid grid-cols-[minmax(0,1fr)_2.5rem_4rem_4.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_6rem_7rem_5rem]";
  return (
    <Card title="Igrači" note={`${list.length} klubova`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pills options={FILTERS.map(([id, label]) => [id, `${label} ${inFilter(id).length}`] as const)} value={filter} onChange={(v) => (setFilter(v), setLimit(PAGE))} />
        <input className={`${input} flex-1 basis-44`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Traži klub…" aria-label="Traži klub" />
      </div>
      <div className="flex flex-col">
        <div className={`${cols} pb-2 text-[13px] text-text-3`}>
          <span>Klub</span>
          <span className="text-right">Utak.</span>
          <span className="text-right">Zadnji put</span>
          <span className="text-right">P · N · I</span>
          <span className="hidden text-right sm:block">Golovi</span>
        </div>
        {found.length === 0 && <p className="m-0 border-t border-white/8 py-3 text-sm text-text-3">Nema igrača za ovaj izbor.</p>}
        {found.slice(0, limit).map((p, i) => (
          <div key={i} className={`${cols} border-t border-white/8 py-2.5 text-sm tabular-nums`}>
            <span className="truncate font-semibold">{p.name}</span>
            <span className="text-right">{p.matches}</span>
            <span className={`text-right ${p.playedToday ? "font-semibold text-accent" : p.active ? "text-white" : "text-text-4"}`}>
              {p.playedToday ? "danas" : p.lastPlayed ? short(p.lastPlayed) : "nikad"}
            </span>
            <span className="text-right text-text-2">
              {p.wins} · {p.draws} · {p.losses}
            </span>
            <span className="hidden text-right text-text-2 sm:block">
              {p.goalsFor}:{p.goalsAgainst}
            </span>
          </div>
        ))}
      </div>
      {found.length > limit && (
        <button type="button" className={`${secondary} self-center`} onClick={() => setLimit(limit + 100)}>
          Prikaži još ({found.length - limit})
        </button>
      )}
    </Card>
  );
}
