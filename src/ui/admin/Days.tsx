"use client";

import { useEffect, useState } from "react";
import { adminApi, adminError, type DayView, type DaysView, type QuestionListItem } from "./adminApi";
import { input, Notice, primary, secondary } from "./Admin";
import { dateLabel } from "../time";

export function Days() {
  const [view, setView] = useState<DaysView | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.days().then(setView, (e) => setError(adminError(e)));
  }, []);

  if (!view) return <Notice>{error || null}</Notice>;
  const day = view.days.find((d) => d.date === editing) ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col gap-3">
        {view.manualAhead < 3 && (
          <Notice kind="warn">
            Ručni setovi su spremni za {view.manualAhead} {view.manualAhead === 1 ? "dan" : "dana"} unaprijed. Za dane bez seta sistem sam bira 8 odobrenih pitanja.
          </Notice>
        )}
        <div className="flex flex-col overflow-hidden rounded-xl border border-line">
          {view.days.map((d) => (
            <button
              key={d.date}
              type="button"
              onClick={() => setEditing(d.date)}
              className={`flex items-center justify-between gap-3 border-b border-divider px-4 py-3 text-left last:border-b-0 ${editing === d.date ? "bg-surface" : "hover:bg-surface/60"}`}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">
                  {dateLabel(d.date)}
                  {d.date === view.today ? " · DANAS" : ""}
                </span>
                <span className="truncate text-xs text-text-3">
                  {d.set?.questions.length ? d.set.questions.map((q) => q.shortLabel).join(" · ") : "Automatska rezerva"}
                </span>
              </div>
              <DayBadge day={d} />
            </button>
          ))}
        </div>
      </section>
      <section>
        {day ? (
          <DayEditor key={day.date + JSON.stringify(day.set)} day={day} onSaved={setView} />
        ) : (
          <p className="m-0 text-sm text-text-3">Izaberi dan da mu složiš set od 8 pitanja.</p>
        )}
      </section>
    </div>
  );
}

function DayBadge({ day }: { day: DayView }) {
  const [label, color] = !day.set
    ? ["Auto", "#7E9686"]
    : day.set.prepared
      ? ["Zaključan", "#A9C2B1"]
      : day.set.source === "manual" && day.set.published
        ? ["Ručni", "#3FBF6E"]
        : day.set.source === "manual"
          ? ["Nacrt", "#E7C873"]
          : ["Auto", "#7E9686"];
  return (
    <span className="flex-none rounded-full border px-2.5 py-1 text-[11px] font-semibold" style={{ color, borderColor: color }}>
      {label}
    </span>
  );
}

function DayEditor({ day, onSaved }: { day: DayView; onSaved: (v: DaysView) => void }) {
  const [picked, setPicked] = useState<string[]>(day.set?.questions.map((q) => q.id) ?? []);
  const [pool, setPool] = useState<QuestionListItem[]>([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "ok" | "warn"; text: string } | null>(null);
  const locked = day.set?.prepared ?? false;

  useEffect(() => {
    adminApi.questions("approved", "").then(
      (r) => setPool(r.questions),
      (e) => setMessage({ kind: "error", text: adminError(e) }),
    );
  }, []);

  const byId = new Map(pool.map((q) => [q.id, q]));
  for (const q of day.set?.questions ?? []) {
    if (!byId.has(q.id)) byId.set(q.id, { id: q.id, prompt: q.prompt, shortLabel: q.shortLabel, category: q.category } as QuestionListItem);
  }
  const visible = pool.filter((q) => !picked.includes(q.id) && q.prompt.toLowerCase().includes(search.toLowerCase()));

  const act = (p: Promise<DaysView>, ok: string) =>
    p.then(
      (v) => {
        onSaved(v);
        setMessage(v.warning ? { kind: "warn", text: `${ok} ${v.warning}` } : { kind: "ok", text: ok });
      },
      (e) => setMessage({ kind: "error", text: adminError(e) }),
    );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h2 className="m-0 font-display text-xl font-bold">{dateLabel(day.date)}</h2>
      {day.set && <span className="text-xs text-text-3">Protivnik: {day.set.opponent}</span>}
      {locked && <Notice kind="warn">Dan je pripremljen i zaključan: nivoi su zamrznuti i set se više ne mijenja.</Notice>}

      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {Array.from({ length: 8 }, (_, i) => {
          const q = picked[i] ? byId.get(picked[i]) : undefined;
          return (
            <li key={i} className="flex items-center gap-2 rounded-lg border border-divider px-3 py-2 text-sm">
              <span className="w-5 text-text-3 tabular-nums">{i + 1}.</span>
              <span className={`flex-1 truncate ${q ? "" : "text-text-4"}`}>{q ? `${q.prompt} · ${q.category}` : "prazno"}</span>
              {q && !locked && (
                <button type="button" className="text-xs font-semibold text-text-3 hover:text-white" onClick={() => setPicked(picked.filter((id) => id !== q.id))}>
                  Ukloni
                </button>
              )}
            </li>
          );
        })}
      </ol>

      {!locked && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={picked.length !== 8} onClick={() => act(adminApi.saveDay(day.date, picked, true), "Set je objavljen.")}>
              Sačuvaj i objavi
            </button>
            <button type="button" className={secondary} disabled={picked.length !== 8} onClick={() => act(adminApi.saveDay(day.date, picked, false), "Sačuvano kao nacrt.")}>
              Sačuvaj kao nacrt
            </button>
            {day.set && (
              <button type="button" className={secondary} onClick={() => act(adminApi.deleteDay(day.date), "Set je obrisan; dan ide na automatsku rezervu.")}>
                Obriši set
              </button>
            )}
          </div>
          {message && <Notice kind={message.kind}>{message.text}</Notice>}
          <p className="m-0 text-xs text-text-3">Nacrt se ne igra: ako do tog dana ne bude objavljen, sistem sam bira pitanja.</p>

          <input className={input} placeholder="Traži odobreno pitanje…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Traži odobreno pitanje" />
          <div className="flex max-h-80 flex-col overflow-y-auto rounded-lg border border-divider">
            {visible.map((q) => (
              <button
                key={q.id}
                type="button"
                disabled={picked.length >= 8}
                onClick={() => setPicked([...picked, q.id])}
                className="flex justify-between gap-3 border-b border-divider px-3 py-2 text-left text-sm last:border-b-0 hover:bg-surface disabled:opacity-40"
              >
                <span className="truncate">{q.prompt}</span>
                <span className="flex-none text-xs text-text-3">
                  {q.category}
                  {q.lastUsedOn ? ` · ${q.lastUsedOn}` : ""}
                </span>
              </button>
            ))}
            {visible.length === 0 && <p className="m-0 p-3 text-sm text-text-3">Nema više odobrenih pitanja.</p>}
          </div>
        </>
      )}
    </div>
  );
}
