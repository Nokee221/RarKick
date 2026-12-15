"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, adminError, STATUS_HINT, STATUS_LABEL, TIER_NAMES, type AnswerDetail, type Category, type QuestionDetail, type QuestionListItem } from "./adminApi";
import { Help, input, Notice, primary, secondary, TIER_OPTIONS } from "./Admin";

const TIERS = [4, 3, 2, 1] as const;

export function Questions({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState("approved");
  const [category, setCategory] = useState(0);
  const [search, setSearch] = useState("");
  const [list, setList] = useState<QuestionListItem[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    adminApi.questions(status, search).then(
      (r) => {
        setError("");
        setList(r.questions);
        setCategories(r.categories);
      },
      (e) => setError(adminError(e)),
    );
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const changed = () => {
    load();
    onChanged();
  };
  const shown = list?.filter((q) => !category || q.categoryId === category) ?? null;

  if (selected) {
    return (
      <div className="flex flex-col gap-4">
        <button type="button" className="self-start text-sm font-semibold text-text-3 hover:text-white" onClick={() => setSelected(null)}>
          ← Nazad na listu
        </button>
        {selected === "new" ? (
          <NewQuestion categories={categories} onCreated={(q) => (setSelected(q.id), changed())} />
        ) : (
          <QuestionEditor key={selected} id={selected} categories={categories} onChanged={changed} />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <input className={`${input} flex-1 basis-56`} placeholder="Traži pitanje…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Traži pitanje" />
        <select className={input} value={category} onChange={(e) => setCategory(Number(e.target.value))} aria-label="Kategorija">
          <option value={0}>Sve kategorije</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className={input} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Sva pitanja</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button type="button" className={primary} onClick={() => setSelected("new")}>
          + Novo pitanje
        </button>
      </div>
      <Notice>{error}</Notice>
      <div className="flex flex-col overflow-hidden rounded-xl border border-line">
        {shown === null && <p className="m-0 p-4 text-sm text-text-3">Učitavam…</p>}
        {shown?.length === 0 && <p className="m-0 p-4 text-sm text-text-3">Nema pitanja za ovaj izbor.</p>}
        {shown?.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => setSelected(q.id)}
            className="flex items-center gap-3 border-b border-divider px-4 py-3 text-left last:border-b-0 hover:bg-surface"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-medium">{q.prompt}</span>
              <span className="text-xs text-text-3">
                {q.category} · {q.answers} odgovora{q.lastUsedOn ? ` · igrano ${q.lastUsedOn}` : " · još nije igrano"}
              </span>
            </span>
            <StatusBadge status={q.status} />
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: QuestionListItem["status"] }) {
  const color = status === "approved" ? "#3FBF6E" : status === "draft" ? "#E7C873" : "#7E9686";
  return (
    <span className="flex-none rounded-full border px-2.5 py-0.5 text-[11px] font-semibold" style={{ color, borderColor: color }}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function QuestionFields({
  value,
  categories,
  onChange,
}: {
  value: { prompt: string; shortLabel: string; categoryId: number };
  categories: Category[];
  onChange: (v: { prompt: string; shortLabel: string; categoryId: number }) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-xs font-semibold text-text-3 sm:col-span-2">
        Pitanje (počinje s „Navedi…“)
        <input className={input} value={value.prompt} onChange={(e) => onChange({ ...value, prompt: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
        Kratki naziv (vidi se u pregledu poslije meča)
        <input className={input} value={value.shortLabel} onChange={(e) => onChange({ ...value, shortLabel: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
        Kategorija
        <select className={input} value={value.categoryId} onChange={(e) => onChange({ ...value, categoryId: Number(e.target.value) })}>
          <option value={0}>Izaberi…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function NewQuestion({ categories, onCreated }: { categories: Category[]; onCreated: (q: QuestionDetail) => void }) {
  const [value, setValue] = useState({ prompt: "", shortLabel: "", categoryId: 0 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h2 className="m-0 font-display text-xl font-bold">Novo pitanje</h2>
      <Help>Pitanje prvo nastaje kao nacrt koji igrači ne vide. Poslije dodaš odgovore (najmanje 15) i klikneš „Pusti u igru“.</Help>
      <QuestionFields value={value} categories={categories} onChange={setValue} />
      <Notice>{error}</Notice>
      <button
        type="button"
        className={`${primary} self-start`}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          adminApi
            .createQuestion(value)
            .then(onCreated, (e) => setError(adminError(e)))
            .finally(() => setBusy(false));
        }}
      >
        Napravi nacrt
      </button>
    </div>
  );
}

function QuestionEditor({ id, categories, onChanged }: { id: string; categories: Category[]; onChanged: () => void }) {
  const [q, setQ] = useState<QuestionDetail | null>(null);
  const [fields, setFields] = useState({ prompt: "", shortLabel: "", categoryId: 0 });
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const show = useCallback((d: QuestionDetail) => {
    setQ(d);
    setFields({ prompt: d.prompt, shortLabel: d.shortLabel, categoryId: d.categoryId });
  }, []);

  useEffect(() => {
    adminApi.question(id).then(show, (e) => setMessage({ kind: "error", text: adminError(e) }));
  }, [id, show]);

  const save = (p: Promise<QuestionDetail>, ok: string) =>
    p.then(
      (d) => {
        show(d);
        setMessage({ kind: "ok", text: ok });
        onChanged();
        return true;
      },
      (e) => {
        setMessage({ kind: "error", text: adminError(e) });
        return false;
      },
    );

  if (!q) return <Notice>{message?.text}</Notice>;
  const dirty = fields.prompt !== q.prompt || fields.shortLabel !== q.shortLabel || fields.categoryId !== q.categoryId;
  const active = q.answers.filter((a) => a.active);
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-xl border border-line p-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={q.status} />
          <span className="flex-1 text-xs text-text-3">
            {STATUS_HINT[q.status]} {q.source === "ai" ? "Napravio AI." : "Napravljeno ručno."}
          </span>
          {q.status !== "approved" && (
            <button type="button" className={primary} onClick={() => save(adminApi.updateQuestion(id, { status: "approved" }), "Pitanje je u igri.")}>
              Pusti u igru
            </button>
          )}
          {q.status !== "archived" && (
            <button type="button" className={secondary} onClick={() => save(adminApi.updateQuestion(id, { status: "archived" }), "Pitanje je arhivirano.")}>
              Arhiviraj
            </button>
          )}
          {q.status === "archived" && (
            <button type="button" className={secondary} onClick={() => save(adminApi.updateQuestion(id, { status: "draft" }), "Pitanje je vraćeno u nacrt.")}>
              Vrati u nacrt
            </button>
          )}
        </div>
        <QuestionFields value={fields} categories={categories} onChange={setFields} />
        {dirty && (
          <button type="button" className={`${primary} self-start`} onClick={() => save(adminApi.updateQuestion(id, fields), "Pitanje je sačuvano.")}>
            Sačuvaj izmjene pitanja
          </button>
        )}
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-base font-semibold">
          Odgovori · {active.length} u igri{q.totalAnswers > 0 ? ` · ${q.totalAnswers} odgovora igrača do sada` : ""}
        </h2>
        <Help>
          Odgovori su složeni kao u igri: što je odgovor rjeđi, to lopta ide dalje. Gore je uvijek najviše odgovora jer rijetkih ima mnogo, ali ih zajedno upiše malo igrača; onih nekoliko dole upiše većina. Klikni „Uredi“ da ispraviš naziv, premjestiš ga u drugi nivo ili dodaš drugi
          način pisanja (npr. „Sutjeska“ za „Bitka na Sutjesci“). Kad se skupi dovoljno igrača, nivo se sam računa iz stvarnih odgovora.
        </Help>
        {TIERS.map((t) => {
          const answers = q.answers.filter((a) => a.tier === t);
          return (
            <div key={t} className="overflow-hidden rounded-xl border border-line">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-divider bg-surface px-4 py-2.5">
                <span className="font-semibold">
                  {TIER_NAMES[t].move} {TIER_NAMES[t].delta}
                </span>
                <span className="text-xs text-text-3">{TIER_NAMES[t].hint}</span>
                <span className="ml-auto text-xs text-text-3">{answers.length}</span>
              </div>
              {answers.length === 0 && <p className="m-0 px-4 py-2.5 text-sm text-text-4">Nijedan odgovor.</p>}
              {answers.map((a) => (
                <AnswerRow key={a.id + a.tier + a.canonical + a.aliases.join() + a.active} answer={a} onSave={(input, ok) => save(adminApi.updateAnswer(a.id, input), ok)} />
              ))}
            </div>
          );
        })}
        <NewAnswer onAdd={(input) => save(adminApi.addAnswer(id, input), "Odgovor je dodan.")} />
      </section>
    </div>
  );
}

const splitAliases = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

function AnswerRow({
  answer,
  onSave,
}: {
  answer: AnswerDetail;
  onSave: (input: { canonical?: string; tier?: number; aliases?: string[]; active?: boolean }, ok: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [canonical, setCanonical] = useState(answer.canonical);
  const [tier, setTier] = useState<number>(answer.tier);
  const [aliases, setAliases] = useState(answer.aliases.join(", "));

  if (!editing) {
    return (
      <div className={`flex items-center gap-3 border-b border-divider px-4 py-2 last:border-b-0 ${answer.active ? "" : "opacity-50"}`}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm">
            {answer.canonical}
            {!answer.active && <span className="ml-2 text-xs text-text-3">(isključen, ne priznaje se)</span>}
          </span>
          {answer.aliases.length > 0 && <span className="truncate text-xs text-text-3">piše se i: {answer.aliases.join(", ")}</span>}
        </span>
        {answer.count > 0 && (
          <span className="text-xs text-text-3 tabular-nums" title="Koliko igrača je dalo ovaj odgovor">
            {answer.count} igr.
          </span>
        )}
        <button type="button" className="text-xs font-semibold text-text-3 hover:text-white" onClick={() => setEditing(true)}>
          Uredi
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 border-b border-divider bg-surface/60 px-4 py-3 last:border-b-0">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
          Naziv
          <input className={input} value={canonical} onChange={(e) => setCanonical(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-3">
          Nivo
          <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))}>
            {TIER_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-3 sm:col-span-2">
          Drugi načini pisanja, odvojeni zarezom (male greške u kucanju se već same priznaju)
          <input className={input} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="sutjeska, bitka kod sutjeske" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} onClick={() => void onSave({ canonical, tier, aliases: splitAliases(aliases) }, "Odgovor je sačuvan.")}>
          Sačuvaj
        </button>
        <button type="button" className={secondary} onClick={() => setEditing(false)}>
          Odustani
        </button>
        <button
          type="button"
          className={`${secondary} ml-auto`}
          onClick={() => void onSave({ active: !answer.active }, answer.active ? "Odgovor je isključen." : "Odgovor je uključen.")}
        >
          {answer.active ? "Isključi (nije tačan)" : "Uključi ponovo"}
        </button>
      </div>
    </div>
  );
}

function NewAnswer({ onAdd }: { onAdd: (input: { canonical: string; tier: number; aliases: string[] }) => Promise<boolean> }) {
  const [canonical, setCanonical] = useState("");
  const [tier, setTier] = useState(2);
  const [aliases, setAliases] = useState("");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-line p-4">
      <span className="text-sm font-semibold">Dodaj tačan odgovor</span>
      <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
        <input className={input} value={canonical} onChange={(e) => setCanonical(e.target.value)} placeholder="Naziv odgovora" aria-label="Novi odgovor" />
        <select className={input} value={tier} onChange={(e) => setTier(Number(e.target.value))} aria-label="Nivo novog odgovora">
          {TIER_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input
          className={`${input} sm:col-span-2`}
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
          placeholder="Drugi načini pisanja (nije obavezno), odvojeni zarezom"
          aria-label="Drugi načini pisanja"
        />
      </div>
      <button
        type="button"
        className={`${primary} self-start`}
        disabled={!canonical.trim()}
        onClick={() =>
          void onAdd({ canonical, tier, aliases: splitAliases(aliases) }).then((ok) => {
            if (!ok) return;
            setCanonical("");
            setAliases("");
          })
        }
      >
        Dodaj
      </button>
    </div>
  );
}
