"use client";

import { useCallback, useEffect, useState } from "react";
import { ACTIVE_DAYS, MIN_ANSWERS } from "@/domain/stats";
import { Competition } from "./Competition";
import { Help, Notice, secondary } from "./Admin";
import { adminApi, adminError, type Stats as StatsData } from "./adminApi";

/** "2026-12-18" → "18.12." */
const short = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

const TIERS = [
  { label: "Promašaj / isteklo", points: "−2", color: "#D9534B" },
  { label: "Pročitao te", points: "−1", color: "#C98A3A" },
  { label: "Pas u noge", points: "+1", color: "#3A82C9" },
  { label: "Kroz noge", points: "+2", color: "#2FA45C" },
  { label: "Joga bonito", points: "+3", color: "#E7C873" },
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
    <div className="flex flex-col gap-6">
      <Competition />
      <StatsView data={data} onRefresh={load} />
    </div>
  );
}

export function StatsView({ data, onRefresh }: { data: StatsData; onRefresh?: () => void }) {
  const p = data.players;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <p className="m-0 text-sm text-text-3">Stanje danas, {short(data.today)}</p>
        <button type="button" className={secondary} onClick={onRefresh}>
          Osvježi
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Big label="Igrali danas" value={p.today} note={`od ${p.played} koji su ikad igrali`} />
        <Big label={`Aktivni (zadnjih ${ACTIVE_DAYS} dana)`} value={p.active} note={`${pct(p.active, p.played)}% igrača`} />
        <Big label="Vraćaju se" value={p.returning} note={`igrali 2+ dana · ${pct(p.returning, p.played)}%`} />
      </div>

      <Section title="Od prijave do igre">
        <Panel>
          <Funnel label="Registrovani" value={p.registered} of={p.registered} />
          <Funnel label="Napravili klub" value={p.withClub} of={p.registered} />
          <Funnel label="Odigrali bar jednu" value={p.played} of={p.registered} />
          <Funnel label="Igrali 2+ dana" value={p.returning} of={p.registered} />
          <Funnel label="Uključili obavještenja" value={p.push} of={p.registered} />
        </Panel>
      </Section>

      <Section title="Utakmice po danu">
        <Panel>
          <PerDay days={data.perDay} />
        </Panel>
      </Section>

      <Section title="Odgovori">
        <div className="grid grid-cols-3 gap-3">
          <Big label="Ukupno" value={data.answers.total} />
          <Big label="Pogođeno" value={`${data.answers.correctPct}%`} />
          <Big label="Isteklo vrijeme" value={`${data.answers.timedOutPct}%`} />
        </div>
        <Panel>
          <Tiers tiers={data.answers.tiers} />
        </Panel>
      </Section>

      <Section title="Pogađanje po kategorijama">
        <Panel>
          {data.categories.length === 0 && <Empty />}
          {data.categories.map((c) => (
            <Row key={c.name} label={c.name} value={c.correctPct} right={`${c.correctPct}% · ${c.answers} odg.`} />
          ))}
        </Panel>
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Najteža pitanja">
          <QuestionList rows={data.hardest} />
        </Section>
        <Section title="Najlakša pitanja">
          <QuestionList rows={data.easiest} />
        </Section>
      </div>
      <p className="-mt-4 m-0 text-xs text-text-3">Pitanje ulazi na listu kad ima bar {MIN_ANSWERS} odgovora.</p>

      <Players list={data.list} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 text-sm font-semibold text-text-2">{title}</h2>
      {children}
    </section>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-4">{children}</div>;
}

function Empty() {
  return <p className="m-0 text-sm text-text-3">Još nema podataka.</p>;
}

function Big({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3">
      <span className="text-xs text-text-3">{label}</span>
      <span className="text-2xl font-bold tabular-nums text-white">{value}</span>
      {note && <span className="text-xs text-text-3">{note}</span>}
    </div>
  );
}

/** A labelled horizontal bar, value in percent. */
function Row({ label, value, right, color = "#2FA45C" }: { label: string; value: number; right: string; color?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_9rem]">
      <span className="truncate text-text-2">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-track">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(value, value > 0 ? 2 : 0)}%`, background: color }} />
      </span>
      <span className="text-right tabular-nums text-text-2">{right}</span>
    </div>
  );
}

function Funnel({ label, value, of }: { label: string; value: number; of: number }) {
  const share = pct(value, of);
  return <Row label={label} value={share} right={`${value} · ${share}%`} color="#3A82C9" />;
}

function PerDay({ days }: { days: StatsData["perDay"] }) {
  if (days.length === 0) return <Empty />;
  const max = Math.max(1, ...days.map((d) => d.matches));
  return (
    <div className="flex h-40 items-end gap-1.5">
      {days.map((d) => (
        <div key={d.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[11px] tabular-nums text-text-2">{d.matches}</span>
          <span className="w-full max-w-10 rounded-t bg-accent" style={{ height: `${(d.matches / max) * 100}px`, minHeight: d.matches > 0 ? 3 : 1 }} />
          <span className="text-[10px] text-text-3">{short(d.date)}</span>
        </div>
      ))}
    </div>
  );
}

function Tiers({ tiers }: { tiers: number[] }) {
  const total = tiers.reduce((a, b) => a + b, 0);
  if (total === 0) return <Empty />;
  return (
    <>
      <div className="flex h-4 overflow-hidden rounded-full" aria-hidden="true">
        {TIERS.map((t, i) => (
          <span key={t.label} style={{ width: `${pct(tiers[i], total)}%`, background: t.color }} />
        ))}
      </div>
      {TIERS.map((t, i) => (
        <Row key={t.label} label={`${t.points}  ${t.label}`} value={pct(tiers[i], total)} right={`${tiers[i]} · ${pct(tiers[i], total)}%`} color={t.color} />
      ))}
    </>
  );
}

function QuestionList({ rows }: { rows: StatsData["hardest"] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      {rows.length === 0 && <p className="m-0 px-4 py-3 text-sm text-text-3">Još nema dovoljno odgovora.</p>}
      {rows.map((q) => (
        <div key={q.prompt} className="flex items-center gap-3 border-b border-divider bg-surface px-4 py-2.5 text-sm last:border-b-0">
          <span className="min-w-0 flex-1">
            <span className="block">{q.prompt}</span>
            <span className="text-xs text-text-3">
              {q.category} · {q.answers} odg.
            </span>
          </span>
          <span className="flex-none text-base font-bold tabular-nums">{q.correctPct}%</span>
        </div>
      ))}
    </div>
  );
}

const FILTERS = [
  ["all", "Svi"],
  ["active", "Aktivni"],
  ["notToday", "Nisu igrali danas"],
] as const;

function Players({ list }: { list: StatsData["list"] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const shown = list.filter((p) => (filter === "active" ? p.active : filter === "notToday" ? !p.playedToday : true));
  return (
    <Section title={`Igrači (${list.length} klubova)`}>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className={`h-8 rounded-full border px-3 text-xs font-semibold ${filter === id ? "border-accent bg-accent text-bg" : "border-line bg-surface text-text-2 hover:text-white"}`}
          >
            {label} ({list.filter((p) => (id === "active" ? p.active : id === "notToday" ? !p.playedToday : true)).length})
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="grid grid-cols-[1fr_2.25rem_3.5rem_4.5rem] gap-2 border-b border-line bg-surface px-4 py-2 text-xs font-semibold text-text-3 sm:grid-cols-[1fr_5rem_6rem_7rem_5rem]">
          <span>Klub</span>
          <span className="text-right">Utak.</span>
          <span className="text-right">Zadnji put</span>
          <span className="text-right">P · N · I</span>
          <span className="hidden text-right sm:block">Golovi</span>
        </div>
        {shown.length === 0 && <p className="m-0 px-4 py-3 text-sm text-text-3">Nema igrača za ovaj filter.</p>}
        {shown.map((p, i) => (
          <div
            key={i}
            className="grid grid-cols-[1fr_2.25rem_3.5rem_4.5rem] items-center gap-2 border-b border-divider px-4 py-2 text-sm tabular-nums last:border-b-0 sm:grid-cols-[1fr_5rem_6rem_7rem_5rem]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={`h-2 w-2 flex-none rounded-full ${p.playedToday ? "bg-accent" : p.active ? "bg-[#3A82C9]" : "bg-track"}`} />
              <span className="truncate">{p.name}</span>
            </span>
            <span className="text-right">{p.matches}</span>
            <span className="text-right text-text-2">{p.lastPlayed ? short(p.lastPlayed) : "nikad"}</span>
            <span className="text-right text-text-2">
              {p.wins} · {p.draws} · {p.losses}
            </span>
            <span className="hidden text-right text-text-2 sm:block">
              {p.goalsFor}:{p.goalsAgainst}
            </span>
          </div>
        ))}
      </div>
      <Help>
        Zelena tačka: igrao danas. Plava: aktivan (igrao u zadnjih {ACTIVE_DAYS} dana). Siva: nije igrao duže ili nikad. Prikazana su samo imena klubova, bez emailova.
      </Help>
    </Section>
  );
}
